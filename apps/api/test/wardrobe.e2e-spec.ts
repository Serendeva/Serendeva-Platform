import * as crypto from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import sharp from 'sharp';
import { Worker } from 'bullmq';
import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { ThrottlerStorage } from '@nestjs/throttler';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';

function signCallback(timestamp: string, rawBody: string): string {
  return crypto
    .createHmac('sha256', INTERNAL_SECRET)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
}

async function makeValidJpegBuffer(): Promise<Buffer> {
  return sharp({
    create: { width: 400, height: 400, channels: 3, background: { r: 120, g: 60, b: 200 } },
  })
    .jpeg()
    .toBuffer();
}

async function registerAndLogin(app: INestApplication, email: string): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
    .expect(201);
  return res.body.data.accessToken as string;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Wardrobe (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  // Instrumented so tests can inspect which S3 commands (and in what order/with what
  // arguments) StorageService issued during a given request -- e.g. proving deletePrefix's
  // ListObjectsV2Command actually fired as part of a DELETE /garments/:id call, not just that
  // the garment row ended up gone. Still fully stubbed: real network I/O is never attempted.
  let s3SendMock: ReturnType<typeof vi.fn>;
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';

  beforeAll(async () => {
    // No live R2/MinIO in this dev environment by design -- see
    // docs/superpowers/specs/2026-07-30-storage-module-design.md ("No local R2 emulator ...
    // testing is unit-level only, with the S3 client mocked -- no live bucket hit in this repo's
    // test suite"). We still construct a *real* S3Client (real credentials/region/endpoint from
    // config) so StorageService.getSignedUrl's presigner -- which signs locally via
    // client.config/middlewareStack and never calls .send() -- keeps exercising real code; only
    // .send() (the actual network I/O for Put/List/Delete) is stubbed so uploadSanitized/
    // deletePrefix don't attempt a real call against a bucket that doesn't exist here.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(S3_CLIENT)
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService): S3Client => {
          const client = new S3Client({
            region: 'auto',
            endpoint: config.get<string>('storage.endpoint'),
            credentials: {
              accessKeyId: config.get<string>('storage.accessKeyId') ?? '',
              secretAccessKey: config.get<string>('storage.secretAccessKey') ?? '',
            },
            forcePathStyle: true,
          });
          s3SendMock = vi.fn(async () => ({
            Contents: [],
            IsTruncated: false,
          }));
          client.send = s3SendMock as unknown as typeof client.send;
          return client;
        },
      })
      // POST /auth/register is @Throttle'd at 5/min; this suite registers more users than that
      // from one loopback client. Swap only the backing store (the guard still runs).
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: async () => ({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: false,
          timeToBlockExpire: 0,
        }),
      })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  afterEach(async () => {
    // Scoped to e2e-created users only. The brief's original `processingJob.deleteMany({ where: {
    // userId: { not: null } } })` would wipe every ProcessingJob row in whatever Postgres this
    // suite runs against -- including real dev data outside this test's own users -- since
    // ProcessingJob has no direct link to the e2e email filter. Collect e2e user ids first and
    // scope the delete to them instead.
    const e2eUsers = await prisma.user.findMany({
      where: { email: { contains: '@e2e-wardrobe.test' } },
      select: { id: true },
    });
    const e2eUserIds = e2eUsers.map((u) => u.id);

    await prisma.garment.deleteMany({
      where: { user: { email: { contains: '@e2e-wardrobe.test' } } },
    });
    if (e2eUserIds.length > 0) {
      await prisma.processingJob.deleteMany({ where: { userId: { in: e2eUserIds } } });
    }
    await prisma.refreshToken.deleteMany({
      where: { user: { email: { contains: '@e2e-wardrobe.test' } } },
    });
    await prisma.user.deleteMany({ where: { email: { contains: '@e2e-wardrobe.test' } } });
  });

  it('uploads a garment, processes it via a real BullMQ round trip, and lands READY', async () => {
    const accessToken = await registerAndLogin(app, 'roundtrip@e2e-wardrobe.test');
    const image = await makeValidJpegBuffer();

    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', image, 'shirt.jpg')
      .expect(202);
    const garmentId = uploadRes.body.data.id as string;

    const job = await prisma.processingJob.findFirst({ where: { entityId: garmentId } });
    expect(job).not.toBeNull();

    const url = new URL(redisUrl);
    const worker = new Worker(
      'garment',
      async (bullJob) => ({
        contractVersion: '1.0.0',
        jobId: bullJob.id,
        type: 'garment:process',
        status: 'COMPLETED',
        entityId: garmentId,
        result: {
          processedImageKey: `users/${job?.userId}/garments/${garmentId}/processed.png`,
          thumbnailKey: `users/${job?.userId}/garments/${garmentId}/thumb.webp`,
          classification: {
            category: 'TOP',
            style: 'CASUAL',
            primaryColor: '#112233',
            secondaryColor: null,
            colorPalette: ['#112233'],
            fabric: 'cotton',
            tags: ['test'],
            confidence: 0.95,
          },
          detectedMeasurements: null,
        },
        error: null,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        workerVersion: 'e2e-stub@1.0.0',
      }),
      {
        prefix: process.env.QUEUE_PREFIX,
        connection: {
          host: url.hostname,
          port: Number(url.port) || 6379,
          username: url.username || undefined,
          password: url.password || undefined,
          maxRetriesPerRequest: null,
        },
      },
    );
    try {
      await new Promise<void>((resolve, reject) => {
        worker.on('completed', () => resolve());
        worker.on('error', reject);
        setTimeout(() => reject(new Error('worker did not complete within 10s')), 10_000);
      });
      // Give the API's own QueueEvents listener a moment to react to the completion.
      await new Promise((resolve) => setTimeout(resolve, 500));
    } finally {
      await worker.close();
    }

    const updated = await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } });
    expect(updated.status).toBe('READY');
    expect(updated.category).toBe('TOP');
  }, 20000);

  it('applies a result via the signed HTTP callback', async () => {
    const accessToken = await registerAndLogin(app, 'callback@e2e-wardrobe.test');
    const image = await makeValidJpegBuffer();
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', image, 'shirt.jpg')
      .expect(202);
    const garmentId = uploadRes.body.data.id as string;
    const job = await prisma.processingJob.findFirstOrThrow({ where: { entityId: garmentId } });

    const envelope = {
      contractVersion: '1.0.0',
      jobId: job.id,
      type: 'garment:process',
      status: 'COMPLETED',
      entityId: garmentId,
      result: {
        processedImageKey: `users/${job.userId}/garments/${garmentId}/processed.png`,
        thumbnailKey: `users/${job.userId}/garments/${garmentId}/thumb.webp`,
        classification: {
          category: 'BOTTOM',
          style: null,
          primaryColor: '#445566',
          secondaryColor: null,
          colorPalette: ['#445566'],
          fabric: null,
          tags: [],
          confidence: 0.3, // below 0.6 -- category/style must stay null
        },
        detectedMeasurements: null,
      },
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'e2e-callback@1.0.0',
    };
    const rawBody = JSON.stringify(envelope);
    const timestamp = String(Math.floor(Date.now() / 1000));

    await request(app.getHttpServer())
      .post(`/internal/jobs/${job.id}/callback`)
      .set('Content-Type', 'application/json')
      .set('X-Serendeva-Timestamp', timestamp)
      .set('X-Serendeva-Signature', signCallback(timestamp, rawBody))
      .send(rawBody)
      .expect(200);

    const updated = await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } });
    expect(updated.status).toBe('READY');
    expect(updated.category).toBeNull(); // low confidence -- left for user confirmation
  });

  it("fails the job, and never marks the garment READY, when a result names another user's files", async () => {
    const accessToken = await registerAndLogin(app, 'stranger-key@e2e-wardrobe.test');
    const image = await makeValidJpegBuffer();
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', image, 'shirt.jpg')
      .expect(202);
    const garmentId = uploadRes.body.data.id as string;
    const job = await prisma.processingJob.findFirstOrThrow({ where: { entityId: garmentId } });

    const rawBody = JSON.stringify({
      contractVersion: '1.0.0',
      jobId: job.id,
      type: 'garment:process',
      status: 'COMPLETED',
      entityId: garmentId,
      result: {
        // Another account's garment folder: a worker bug or a compromised worker could name this.
        processedImageKey: 'users/someone-else/garments/their-garment/processed.png',
        thumbnailKey: `users/${job.userId}/garments/${garmentId}/thumb.webp`,
        classification: {
          category: 'TOP',
          style: null,
          primaryColor: '#445566',
          secondaryColor: null,
          colorPalette: ['#445566'],
          fabric: null,
          tags: [],
          confidence: 0.9,
        },
        detectedMeasurements: null,
      },
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'e2e-callback@1.0.0',
    });
    const timestamp = String(Math.floor(Date.now() / 1000));

    await request(app.getHttpServer())
      .post(`/internal/jobs/${job.id}/callback`)
      .set('Content-Type', 'application/json')
      .set('X-Serendeva-Timestamp', timestamp)
      .set('X-Serendeva-Signature', signCallback(timestamp, rawBody))
      .send(rawBody)
      .expect(200);

    const failedJob = await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(failedJob.status).toBe('FAILED');
    expect(failedJob.errorCode).toBe('RESULT_KEYS_INVALID');
    const garment = await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } });
    expect(garment.status).not.toBe('READY');
    expect(garment.processedImageKey).toBeNull();
  });

  it('rejects a callback with an invalid signature', async () => {
    const body = JSON.stringify({ jobId: 'job_nonexistent' });
    const timestamp = String(Math.floor(Date.now() / 1000));
    await request(app.getHttpServer())
      .post('/internal/jobs/job_nonexistent/callback')
      .set('Content-Type', 'application/json')
      .set('X-Serendeva-Timestamp', timestamp)
      .set('X-Serendeva-Signature', 'wrong'.repeat(16))
      .send(body)
      .expect(403);
  });

  it('is idempotent: the same result delivered twice via the callback has no double side effect', async () => {
    const accessToken = await registerAndLogin(app, 'idempotent@e2e-wardrobe.test');
    const image = await makeValidJpegBuffer();
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', image, 'shirt.jpg')
      .expect(202);
    const garmentId = uploadRes.body.data.id as string;
    const job = await prisma.processingJob.findFirstOrThrow({ where: { entityId: garmentId } });

    const envelope = {
      contractVersion: '1.0.0',
      jobId: job.id,
      type: 'garment:process',
      status: 'COMPLETED',
      entityId: garmentId,
      result: {
        processedImageKey: `users/${job.userId}/garments/${garmentId}/processed.png`,
        thumbnailKey: `users/${job.userId}/garments/${garmentId}/thumb.webp`,
        classification: {
          category: 'DRESS',
          style: null,
          primaryColor: '#000000',
          secondaryColor: null,
          colorPalette: [],
          fabric: null,
          tags: [],
          confidence: 0.9,
        },
        detectedMeasurements: null,
      },
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'e2e@1.0.0',
    };
    const rawBody = JSON.stringify(envelope);
    const send = () => {
      const timestamp = String(Math.floor(Date.now() / 1000));
      return request(app.getHttpServer())
        .post(`/internal/jobs/${job.id}/callback`)
        .set('Content-Type', 'application/json')
        .set('X-Serendeva-Timestamp', timestamp)
        .set('X-Serendeva-Signature', signCallback(timestamp, rawBody))
        .send(rawBody)
        .expect(200);
    };

    await send();
    const afterFirst = await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } });

    await send(); // duplicate -- must not throw, must not double-apply
    const afterSecond = await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } });

    const jobRow = await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(jobRow.status).toBe('COMPLETED');
    // The second delivery must be a true no-op at the DB level: JobResultService's
    // already-terminal guard should skip GarmentResultHandler.onCompleted entirely on
    // redelivery, so every field on the row -- including processedAt, which onCompleted
    // stamps with `new Date()` on each call it actually runs -- must be byte-identical
    // between the two snapshots, not merely "still READY".
    expect(afterSecond).toEqual(afterFirst);
  });

  describe('upload edge cases', () => {
    const garmentCount = async (email: string): Promise<number> =>
      prisma.garment.count({ where: { user: { email } } });

    it('answers an oversize upload with 413 FILE_TOO_LARGE (not INTERNAL_ERROR) and creates nothing', async () => {
      const email = 'oversize@e2e-wardrobe.test';
      const accessToken = await registerAndLogin(app, email);
      const res = await request(app.getHttpServer())
        .post('/api/v1/wardrobe/garments')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('image', Buffer.alloc(11 * 1024 * 1024, 1), 'big.jpg')
        .expect(413);
      expect(res.body.error.code).toBe('FILE_TOO_LARGE');
      expect(await garmentCount(email)).toBe(0);
    });

    it('rejects a non-image with 400 FILE_INVALID_TYPE and leaves no ghost garment behind', async () => {
      const email = 'badtype@e2e-wardrobe.test';
      const accessToken = await registerAndLogin(app, email);
      const res = await request(app.getHttpServer())
        .post('/api/v1/wardrobe/garments')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('image', Buffer.from('definitely not an image'), 'x.jpg')
        .expect(400);
      expect(res.body.error.code).toBe('FILE_INVALID_TYPE');
      expect(await garmentCount(email)).toBe(0);
      const list = await request(app.getHttpServer())
        .get('/api/v1/wardrobe/garments')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(list.body.data).toEqual([]);
    });

    it('accepts a single season value in the multipart form', async () => {
      const accessToken = await registerAndLogin(app, 'season@e2e-wardrobe.test');
      const res = await request(app.getHttpServer())
        .post('/api/v1/wardrobe/garments')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('image', await makeValidJpegBuffer(), 'a.jpg')
        .field('season', 'SUMMER')
        .expect(202);
      const row = await prisma.garment.findUniqueOrThrow({ where: { id: res.body.data.id } });
      expect(row.season).toEqual(['SUMMER']);
    });

    it('accepts a repeated season field as an array', async () => {
      const accessToken = await registerAndLogin(app, 'seasons@e2e-wardrobe.test');
      const res = await request(app.getHttpServer())
        .post('/api/v1/wardrobe/garments')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('image', await makeValidJpegBuffer(), 'a.jpg')
        .field('season', 'SUMMER')
        .field('season', 'AUTUMN')
        .expect(202);
      const row = await prisma.garment.findUniqueOrThrow({ where: { id: res.body.data.id } });
      expect([...row.season].sort()).toEqual(['AUTUMN', 'SUMMER']);
    });

    it('explains validation failures per field, without echoing the submitted value', async () => {
      const accessToken = await registerAndLogin(app, 'details@e2e-wardrobe.test');
      const res = await request(app.getHttpServer())
        .post('/api/v1/wardrobe/garments')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('image', await makeValidJpegBuffer(), 'a.jpg')
        .field('season', 'MONSOON-SECRET')
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details).toEqual([
        { field: expect.stringContaining('season'), message: expect.any(String) },
      ]);
      expect(JSON.stringify(res.body)).not.toContain('MONSOON-SECRET');
    });
  });

  it('deletes the R2 prefix before deleting the garment row', async () => {
    const accessToken = await registerAndLogin(app, 'delete@e2e-wardrobe.test');
    const image = await makeValidJpegBuffer();
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', image, 'shirt.jpg')
      .expect(202);
    const garmentId = uploadRes.body.data.id as string;
    const { userId } = await prisma.garment.findUniqueOrThrow({
      where: { id: garmentId },
      select: { userId: true },
    });

    // Isolate the S3 calls this DELETE request itself makes -- the upload above already
    // triggered a PutObjectCommand, and mockClear() drops that unrelated history.
    s3SendMock.mockClear();

    await request(app.getHttpServer())
      .delete(`/api/v1/wardrobe/garments/${garmentId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    // Proves deletePrefix's ListObjectsV2Command (the first S3 call StorageService.deletePrefix
    // makes) genuinely fired as part of this delete request, scoped to this garment's own R2
    // prefix -- not just that the garment row is gone afterward.
    const listCalls = s3SendMock.mock.calls.filter(
      ([command]) => command instanceof ListObjectsV2Command,
    );
    expect(listCalls.length).toBeGreaterThan(0);
    expect(listCalls[0][0].input).toMatchObject({
      Prefix: `users/${userId}/garments/${garmentId}/`,
    });

    const gone = await prisma.garment.findUnique({ where: { id: garmentId } });
    expect(gone).toBeNull();
  });
});
