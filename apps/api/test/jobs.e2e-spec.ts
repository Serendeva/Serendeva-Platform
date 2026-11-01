import * as crypto from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { S3Client } from '@aws-sdk/client-s3';
import { Queue } from 'bullmq';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-jobs.test';
const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';
const MEASUREMENT = 81.37; // a body measurement hidden in a payload: must never come back out
const STACK =
  'Error: ECONNREFUSED 10.0.0.5:5432 at Pool.connect (/srv/app/node_modules/pg/pool.js:1)';

interface Ctx {
  token: string;
  userId: string;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Job status (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seq = 0;
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const queuedJobIds = new Set<string>();

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const get = (ctx: Ctx, path: string): request.Test =>
    http().get(`/api/v1${path}`).set('Authorization', `Bearer ${ctx.token}`);

  async function newUser(): Promise<Ctx> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { token: res.body.data.accessToken as string, userId: id };
  }

  let at = 0;
  /** Seed a ProcessingJob directly; `at` makes queuedAt strictly increasing (newest = last created). */
  function seedJob(userId: string | null, overrides: Record<string, unknown> = {}) {
    return prisma.processingJob.create({
      data: {
        type: 'garment:process',
        status: 'QUEUED',
        contractVersion: '1.1.0',
        payload: {
          garmentKey: `users/${userId}/garments/x/original.jpg`,
          measurement: MEASUREMENT,
        },
        inputHash: 'hash_internal',
        traceId: 'trace_internal',
        userId,
        entityId: 'gar_1',
        entityType: 'garment',
        queuedAt: new Date(Date.now() - 600_000 + ++at * 1000),
        ...overrides,
      },
    });
  }

  beforeAll(async () => {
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
          client.send = vi.fn(async () => ({
            Contents: [],
            IsTruncated: false,
          })) as unknown as typeof client.send;
          return client;
        },
      })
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
    const url = new URL(redisUrl);
    const queue = new Queue('avatar', {
      prefix: process.env.QUEUE_PREFIX,
      connection: { host: url.hostname, port: Number(url.port) || 6379 },
    });
    await Promise.all(
      [...queuedJobIds].map(async (id) =>
        (await queue.getJob(id))?.remove().catch(() => undefined),
      ),
    );
    await queue.close();
    await app?.close();
  });

  afterEach(async () => {
    const users = await prisma.user.findMany({
      where: { email: { contains: DOMAIN } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    if (ids.length > 0) await prisma.processingJob.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  it('requires authentication on both routes', async () => {
    await http().get('/api/v1/jobs').expect(401);
    await http().get('/api/v1/jobs/anything').expect(401);
  });

  describe('listing', () => {
    it("returns only the caller's jobs, newest first, with pagination", async () => {
      const me = await newUser();
      const other = await newUser();
      const oldest = await seedJob(me.userId);
      const middle = await seedJob(me.userId, { status: 'COMPLETED', completedAt: new Date() });
      const newest = await seedJob(me.userId);
      await seedJob(other.userId);
      await seedJob(null); // an ownerless job is never visible to anyone

      const res = await get(me, '/jobs').expect(200);
      expect(res.body.data.map((j: { id: string }) => j.id)).toEqual([
        newest.id,
        middle.id,
        oldest.id,
      ]);
      expect(res.body.meta.pagination).toEqual({ page: 1, pageSize: 20, total: 3, totalPages: 1 });

      const page2 = await get(me, '/jobs?pageSize=2&page=2').expect(200);
      expect(page2.body.data.map((j: { id: string }) => j.id)).toEqual([oldest.id]);
      expect(page2.body.meta.pagination).toMatchObject({ total: 3, totalPages: 2 });
    });

    it('orders jobs with identical queuedAt deterministically (id descending)', async () => {
      const me = await newUser();
      const sameInstant = new Date(Date.now() - 300_000);
      const a = await seedJob(me.userId, { queuedAt: sameInstant });
      const b = await seedJob(me.userId, { queuedAt: sameInstant });
      const expected = [a.id, b.id].sort().reverse();
      const first = await get(me, '/jobs').expect(200);
      const second = await get(me, '/jobs').expect(200);
      expect(first.body.data.map((j: { id: string }) => j.id)).toEqual(expected);
      expect(second.body.data.map((j: { id: string }) => j.id)).toEqual(expected);
    });

    it('returns an empty page with the true total when the page is past the end', async () => {
      const me = await newUser();
      await seedJob(me.userId);
      const res = await get(me, '/jobs?page=5').expect(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.pagination).toMatchObject({ page: 5, total: 1, totalPages: 1 });
    });

    it('status=active returns exactly QUEUED and PROCESSING', async () => {
      const me = await newUser();
      const queued = await seedJob(me.userId);
      const processing = await seedJob(me.userId, { status: 'PROCESSING', startedAt: new Date() });
      await seedJob(me.userId, { status: 'COMPLETED', completedAt: new Date() });
      await seedJob(me.userId, {
        status: 'FAILED',
        completedAt: new Date(),
        errorCode: 'WORKER_FAILED',
      });

      const res = await get(me, '/jobs?status=active').expect(200);
      expect(res.body.data.map((j: { id: string }) => j.id).sort()).toEqual(
        [queued.id, processing.id].sort(),
      );
      const failed = await get(me, '/jobs?status=FAILED').expect(200);
      expect(failed.body.data).toHaveLength(1);
    });

    it('filters by type', async () => {
      const me = await newUser();
      await seedJob(me.userId);
      const tryOn = await seedJob(me.userId, {
        type: 'avatar:render-try-on',
        entityType: 'outfit',
      });
      const res = await get(me, '/jobs?type=avatar:render-try-on').expect(200);
      expect(res.body.data.map((j: { id: string }) => j.id)).toEqual([tryOn.id]);
    });

    it('returns an empty page for a user with no jobs', async () => {
      const me = await newUser();
      const res = await get(me, '/jobs').expect(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.pagination.total).toBe(0);
    });

    it('rejects out-of-range pagination and unknown filters with 400', async () => {
      const me = await newUser();
      await get(me, '/jobs?pageSize=101').expect(400);
      await get(me, '/jobs?status=DONE').expect(400);
      await get(me, '/jobs?userId=someone_else').expect(400);
    });
  });

  describe('single job and data exposure', () => {
    it('never exposes the payload, hashes, trace ids, raw keys or measurements', async () => {
      const me = await newUser();
      const job = await seedJob(me.userId, {
        status: 'COMPLETED',
        completedAt: new Date(),
        result: {
          processedImageKey: `users/${me.userId}/garments/gar_1/processed.webp`,
          thumbnailKey: `users/${me.userId}/garments/gar_1/thumb.webp`,
          classification: {
            category: 'TOP',
            style: 'CASUAL',
            primaryColor: '#4A90D9',
            secondaryColor: null,
            colorPalette: ['#4A90D9'],
            fabric: 'cotton',
            tags: [],
            confidence: 0.9,
          },
          detectedMeasurements: null,
        },
      });
      const single = await get(me, `/jobs/${job.id}`).expect(200);
      const list = await get(me, '/jobs').expect(200);

      expect(single.body.data.result).toEqual({
        garmentId: 'gar_1',
        category: 'TOP',
        primaryColor: '#4A90D9',
      });
      for (const body of [JSON.stringify(single.body), JSON.stringify(list.body)]) {
        expect(body).not.toContain('users/');
        expect(body).not.toContain(String(MEASUREMENT));
        expect(body).not.toContain('hash_internal');
        expect(body).not.toContain('trace_internal');
        expect(body).not.toContain('payload');
      }
    });

    it("gives another user's job and a nonsense id the same 404", async () => {
      const me = await newUser();
      const other = await newUser();
      const theirs = await seedJob(other.userId);
      const foreign = await get(me, `/jobs/${theirs.id}`).expect(404);
      const nonsense = await get(me, '/jobs/not-a-real-job-id').expect(404);
      expect(foreign.body.error.code).toBe('JOB_NOT_FOUND');
      expect({
        ...foreign.body,
        error: { ...foreign.body.error, timestamp: '', path: '' },
      }).toEqual({
        ...nonsense.body,
        error: { ...nonsense.body.error, timestamp: '', path: '' },
      });
    });

    it('hides platform error detail but keeps a worker error written for users', async () => {
      const me = await newUser();
      const platform = await seedJob(me.userId, {
        status: 'FAILED',
        completedAt: new Date(),
        errorCode: 'WORKER_FAILED',
        errorMessage: STACK,
      });
      const worker = await seedJob(me.userId, {
        status: 'FAILED',
        completedAt: new Date(),
        errorCode: 'LANDMARKS_NOT_FOUND',
        errorMessage: 'We could not see your whole body. Please retake the photo.',
      });
      const a = await get(me, `/jobs/${platform.id}`).expect(200);
      const b = await get(me, `/jobs/${worker.id}`).expect(200);
      expect(JSON.stringify(a.body)).not.toContain('ECONNREFUSED');
      expect(JSON.stringify(a.body)).not.toContain('node_modules');
      expect(a.body.data.error.code).toBe('WORKER_FAILED');
      expect(b.body.data.error).toEqual({
        code: 'LANDMARKS_NOT_FOUND',
        message: 'We could not see your whole body. Please retake the photo.',
      });
    });

    it('never shows free text for an unlisted code or one that mentions a storage path', async () => {
      const me = await newUser();
      const leaky = await seedJob(me.userId, {
        status: 'FAILED',
        completedAt: new Date(),
        errorCode: 'INPUT_ASSET_MISSING',
        errorMessage: 'asset users/u_1/tmp/body-photos/abc.jpg not found',
      });
      const unlisted = await seedJob(me.userId, {
        status: 'FAILED',
        completedAt: new Date(),
        errorCode: 'UNKNOWN',
        errorMessage: 'FAILED result envelope is missing error details',
      });
      const a = await get(me, `/jobs/${leaky.id}`).expect(200);
      const b = await get(me, `/jobs/${unlisted.id}`).expect(200);
      expect(JSON.stringify(a.body)).not.toContain('body-photos');
      expect(JSON.stringify(b.body)).not.toContain('envelope');
      expect(b.body.data.error.code).toBe('UNKNOWN');
    });

    it('returns no result for a not-yet-projected job type even when one is stored', async () => {
      const me = await newUser();
      const job = await seedJob(me.userId, {
        type: 'body:measure',
        entityType: 'user',
        status: 'COMPLETED',
        completedAt: new Date(),
        result: { waistCm: MEASUREMENT, keys: ['users/x/tmp/body-photos/a.jpg'] },
      });
      const res = await get(me, `/jobs/${job.id}`).expect(200);
      expect(res.body.data.result).toBeNull();
      expect(JSON.stringify(res.body)).not.toContain(String(MEASUREMENT));
    });
  });

  describe('try-on results', () => {
    async function tryOnJob(ctx: Ctx, keys: { previewKey: string; sceneKey: string | null }) {
      return seedJob(ctx.userId, {
        type: 'avatar:render-try-on',
        entityType: 'outfit',
        entityId: 'o_1',
        status: 'COMPLETED',
        completedAt: new Date(),
        result: {
          avatarId: 'a_1',
          outfitId: 'o_1',
          ...keys,
          thumbnailKey: null,
          modelVersion: 'v1',
          fileSizeBytes: 10,
          durationMs: 5,
        },
      });
    }

    it('signs URLs for keys inside the job folder', async () => {
      const me = await newUser();
      const job = await tryOnJob(me, { previewKey: 'PLACEHOLDER', sceneKey: null });
      const folder = `users/${me.userId}/outfits/o_1/try-on/${job.id}/`;
      await prisma.processingJob.update({
        where: { id: job.id },
        data: {
          result: {
            avatarId: 'a_1',
            outfitId: 'o_1',
            previewKey: `${folder}preview.webp`,
            sceneKey: `${folder}scene.glb`,
            thumbnailKey: null,
            modelVersion: 'v1',
            fileSizeBytes: 10,
            durationMs: 5,
          },
        },
      });
      const res = await get(me, `/jobs/${job.id}`).expect(200);
      expect(res.body.data.result).toMatchObject({
        avatarId: 'a_1',
        outfitId: 'o_1',
        thumbnailUrl: null,
      });
      expect(res.body.data.result.previewUrl).toContain('preview.webp');
      expect(res.body.data.result.sceneUrl).toContain('scene.glb');
    });

    it("returns no result (and no URLs) when a stored key points at another user's folder", async () => {
      const me = await newUser();
      const other = await newUser();
      const job = await tryOnJob(me, {
        previewKey: `users/${other.userId}/outfits/o_1/try-on/whatever/preview.webp`,
        sceneKey: null,
      });
      const res = await get(me, `/jobs/${job.id}`).expect(200);
      expect(res.body.data.result).toBeNull();
      expect(JSON.stringify(res.body)).not.toContain(other.userId);
    });

    it("returns no result when the stored try-on result belongs to a different outfit than the job's", async () => {
      const me = await newUser();
      const job = await tryOnJob(me, { previewKey: 'PLACEHOLDER', sceneKey: null });
      const folder = `users/${me.userId}/outfits/o_1/try-on/${job.id}/`;
      await prisma.processingJob.update({
        where: { id: job.id },
        data: {
          entityId: 'o_2', // the job was for o_2 but the stored result claims o_1
          result: {
            avatarId: 'a_1',
            outfitId: 'o_1',
            previewKey: `${folder}preview.webp`,
            sceneKey: null,
            thumbnailKey: null,
            modelVersion: 'v1',
            fileSizeBytes: 10,
            durationMs: 5,
          },
        },
      });
      const res = await get(me, `/jobs/${job.id}`).expect(200);
      expect(res.body.data.result).toBeNull();
    });

    it('returns no result for an ownerless try-on job (not reachable via the API at all)', async () => {
      const me = await newUser();
      const ownerless = await seedJob(null, { type: 'avatar:render-try-on', status: 'COMPLETED' });
      await get(me, `/jobs/${ownerless.id}`).expect(404);
    });

    it('reflects a real try-on end to end: queued -> signed callback -> COMPLETED with URLs', async () => {
      const me = await newUser();
      await prisma.avatar.create({
        data: { userId: me.userId, status: 'READY', meshKey: 'm.glb', processedAt: new Date() },
      });
      const avatar = await prisma.avatar.findUniqueOrThrow({ where: { userId: me.userId } });
      const garment = await prisma.garment.create({
        data: {
          userId: me.userId,
          status: 'READY',
          category: 'TOP',
          originalImageKey: 'o.jpg',
          processedImageKey: 'p.webp',
        },
      });
      const outfit = await prisma.outfit.create({
        data: {
          userId: me.userId,
          items: { create: [{ garmentId: garment.id, category: 'TOP' }] },
        },
      });

      const queued = await http()
        .post('/api/v1/avatar/try-on')
        .set('Authorization', `Bearer ${me.token}`)
        .send({ outfitId: outfit.id })
        .expect(202);
      const jobId = queued.body.data.jobId as string;
      queuedJobIds.add(jobId);

      const waiting = await get(me, `/jobs/${jobId}`).expect(200);
      expect(waiting.body.data).toMatchObject({ status: 'QUEUED', progress: 0, result: null });
      const active = await get(me, '/jobs?status=active').expect(200);
      expect(active.body.data.map((j: { id: string }) => j.id)).toContain(jobId);

      const folder = `users/${me.userId}/outfits/${outfit.id}/try-on/${jobId}/`;
      const rawBody = JSON.stringify({
        contractVersion: '1.1.0',
        jobId,
        type: 'avatar:render-try-on',
        status: 'COMPLETED',
        entityId: outfit.id,
        result: {
          avatarId: avatar.id,
          outfitId: outfit.id,
          previewKey: `${folder}preview.webp`,
          sceneKey: null,
          thumbnailKey: null,
          modelVersion: 'e2e',
          fileSizeBytes: 1,
          durationMs: 1,
        },
        error: null,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        workerVersion: 'e2e',
      });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = crypto
        .createHmac('sha256', INTERNAL_SECRET)
        .update(`${timestamp}.${rawBody}`)
        .digest('hex');
      await http()
        .post(`/internal/jobs/${jobId}/callback`)
        .set('Content-Type', 'application/json')
        .set('X-Serendeva-Timestamp', timestamp)
        .set('X-Serendeva-Signature', signature)
        .send(rawBody)
        .expect(200);

      const done = await get(me, `/jobs/${jobId}`).expect(200);
      expect(done.body.data).toMatchObject({ status: 'COMPLETED', progress: 100 });
      expect(done.body.data.result.previewUrl).toContain('preview.webp');
      expect(done.body.data.result.sceneUrl).toBeNull();
      const stillActive = await get(me, '/jobs?status=active').expect(200);
      expect(stillActive.body.data.map((j: { id: string }) => j.id)).not.toContain(jobId);
    });
  });
});
