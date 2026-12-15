import * as crypto from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import sharp from 'sharp';
import { Worker } from 'bullmq';
import { S3Client } from '@aws-sdk/client-s3';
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

async function registerAndLogin(
  app: INestApplication,
  email: string,
  { consent = true }: { consent?: boolean } = {},
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
    .expect(201);
  const token = res.body.data.accessToken as string;
  // Avatars are built from body photos or metrics, so POST /avatar needs body-data consent.
  if (consent) {
    await request(app.getHttpServer())
      .put('/api/v1/users/me/consents/body-data')
      .set('Authorization', `Bearer ${token}`)
      .send({ granted: true })
      .expect(200);
  }
  return token;
}

/** A result whose files are inside the job's own folder, as the platform requires of every worker result. */
function makeAvatarResult(
  job: { userId: string | null; entityId: string | null },
  overrides: Partial<Record<string, unknown>> = {},
) {
  const folder = `users/${job.userId}/avatar/${job.entityId}`;
  return {
    meshKey: `${folder}/model.glb`,
    thumbnailKey: `${folder}/thumb.webp`,
    polyCount: 15000,
    fileSizeBytes: 2400000,
    photosDeleted: true,
    ...overrides,
  };
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Avatar (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  // Every call the storage layer makes to R2 (the client is stubbed; nothing leaves the process).
  let s3SendMock: ReturnType<typeof vi.fn>;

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
          s3SendMock = vi.fn(async () => ({
            Contents: [],
            IsTruncated: false,
          }));
          client.send = s3SendMock as unknown as typeof client.send;
          return client;
        },
      })
      // AuthController#register and AvatarController#create are both @Throttle'd at
      // 5/60s, and this suite makes 7 register calls + up to 6 avatar-create calls from
      // the same loopback client within a single `describe`'s app instance -- well past
      // real production limits meant for abuse protection, not for this file's own test
      // count. No test here asserts on 429, so the real fix is to stub the storage (the
      // guard's canActivate still runs -- only the backing store is swapped) rather than
      // bypass the guard outright.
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
    const e2eUsers = await prisma.user.findMany({
      where: { email: { contains: '@e2e-avatar.test' } },
      select: { id: true },
    });
    const e2eUserIds = e2eUsers.map((u) => u.id);

    await prisma.avatar.deleteMany({
      where: { user: { email: { contains: '@e2e-avatar.test' } } },
    });
    await prisma.bodyMetrics.deleteMany({
      where: { user: { email: { contains: '@e2e-avatar.test' } } },
    });
    if (e2eUserIds.length > 0) {
      await prisma.processingJob.deleteMany({ where: { userId: { in: e2eUserIds } } });
    }
    await prisma.refreshToken.deleteMany({
      where: { user: { email: { contains: '@e2e-avatar.test' } } },
    });
    await prisma.user.deleteMany({ where: { email: { contains: '@e2e-avatar.test' } } });
  });

  it('creates an avatar from an uploaded photo and processes it via a real BullMQ round trip', async () => {
    const accessToken = await registerAndLogin(app, 'photo-roundtrip@e2e-avatar.test');
    const image = await makeValidJpegBuffer();

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .field('heightCm', '172')
      .attach('frontPhoto', image, 'front.jpg')
      .expect(202);
    expect(createRes.body.data.status).toBe('GENERATING');

    // Query by entityId (the avatarId just returned), mirroring wardrobe.e2e-spec.ts's
    // established `findFirst({ where: { entityId } })` idiom -- the brief's original
    // `userId: expect.any(String)` is a Vitest asymmetric matcher, not a valid Prisma
    // query value, and `orderBy: { createdAt: ... }` doesn't exist on ProcessingJob
    // (the schema field is `queuedAt`).
    const avatarId = createRes.body.data.id as string;
    const job = await prisma.processingJob.findFirstOrThrow({
      where: { entityId: avatarId, type: 'avatar:generate' },
    });

    const url = new URL(redisUrl);
    const worker = new Worker(
      'avatar',
      async (bullJob) => ({
        contractVersion: '1.0.0',
        jobId: bullJob.id,
        type: 'avatar:generate',
        status: 'COMPLETED',
        entityId: job.entityId,
        result: makeAvatarResult(job),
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
        // Scoped to this test's own job.id (ProcessingJob.id == BullMQ jobId, per
        // schema.prisma) -- the shared dev `avatar` queue can carry stale unconsumed
        // jobs from a prior interrupted run (only this test spins up a worker; others
        // enqueue and never drain), and an unscoped 'completed' listener would resolve
        // on any of those instead of the job this test actually cares about.
        worker.on('completed', (bullJob) => {
          if (bullJob.id === job.id) resolve();
        });
        worker.on('error', reject);
        setTimeout(() => reject(new Error('worker did not complete within 10s')), 10_000);
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
    } finally {
      await worker.close();
    }

    const updated = await prisma.avatar.findUniqueOrThrow({
      where: { id: job.entityId as string },
    });
    expect(updated.status).toBe('READY');
    expect(updated.polyCount).toBe(15000);
  }, 20000);

  it('creates an avatar from existing BodyMetrics with no uploaded photos', async () => {
    const accessToken = await registerAndLogin(app, 'metrics-based@e2e-avatar.test');
    const { id: userId } = await prisma.user.findUniqueOrThrow({
      where: { email: 'metrics-based@e2e-avatar.test' },
      select: { id: true },
    });
    // Stands in for Umaya's not-yet-built BodyMetrics endpoint -- inserted directly.
    await prisma.bodyMetrics.create({
      data: { userId, height: 175.5, chest: 96.2, waist: 82.1, hips: 98, source: 'manual' },
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(202);
    expect(res.body.data.status).toBe('GENERATING');

    // Important finding #6: a 202 + GENERATING only proves the request was accepted, not
    // that mapMeasurements' key-rename (height -> heightCm etc.) actually ran correctly
    // against a real BodyMetrics row. Assert the enqueued ProcessingJob's payload carries
    // the mapped measurements, not the raw BodyMetrics column names.
    const avatarId = res.body.data.id as string;
    const job = await prisma.processingJob.findFirstOrThrow({
      where: { entityId: avatarId, type: 'avatar:generate' },
    });
    const payload = job.payload as { measurements?: Record<string, number> };
    expect(payload.measurements).toEqual({
      heightCm: 175.5,
      chestCm: 96.2,
      waistCm: 82.1,
      hipsCm: 98,
    });
  });

  it('rejects avatar creation with neither a photo nor existing BodyMetrics', async () => {
    const accessToken = await registerAndLogin(app, 'no-input@e2e-avatar.test');
    await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(400);
  });

  describe('body-data consent', () => {
    const putConsent = (token: string, granted: boolean): request.Test =>
      request(app.getHttpServer())
        .put('/api/v1/users/me/consents/body-data')
        .set('Authorization', `Bearer ${token}`)
        .send({ granted });
    const avatarRows = async (email: string): Promise<number> =>
      prisma.avatar.count({ where: { user: { email } } });
    const jobRows = async (email: string): Promise<number> =>
      prisma.processingJob.count({
        where: { userId: (await prisma.user.findUniqueOrThrow({ where: { email } })).id },
      });

    it('refuses a photo upload without consent: 403 CONSENT_REQUIRED, and nothing is stored, uploaded or queued', async () => {
      const email = 'no-consent-photo@e2e-avatar.test';
      const token = await registerAndLogin(app, email, { consent: false });
      s3SendMock.mockClear();

      const res = await request(app.getHttpServer())
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${token}`)
        .field('heightCm', '172')
        .attach('frontPhoto', await makeValidJpegBuffer(), 'front.jpg')
        .expect(403);

      expect(res.body.error.code).toBe('CONSENT_REQUIRED');
      expect(await avatarRows(email)).toBe(0);
      expect(await jobRows(email)).toBe(0);
      expect(s3SendMock).not.toHaveBeenCalled();
    });

    it('checks consent before it looks at the upload (an invalid file is a 403, not a 400)', async () => {
      const token = await registerAndLogin(app, 'no-consent-badfile@e2e-avatar.test', {
        consent: false,
      });
      await request(app.getHttpServer())
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${token}`)
        .field('heightCm', '172')
        .attach('frontPhoto', Buffer.from('not an image'), 'front.jpg')
        .expect(403);
    });

    it('refuses the no-photo path too: saved body metrics are body data', async () => {
      const email = 'no-consent-metrics@e2e-avatar.test';
      const token = await registerAndLogin(app, email, { consent: false });
      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      await prisma.bodyMetrics.create({
        data: { userId: user.id, height: 175, weight: 70, chest: 95, waist: 80, hips: 98 },
      });

      const res = await request(app.getHttpServer())
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);

      expect(res.body.error.code).toBe('CONSENT_REQUIRED');
      expect(await avatarRows(email)).toBe(0);
    });

    it('stops working again once consent is revoked, while viewing and deleting the avatar still work', async () => {
      const email = 'revoked@e2e-avatar.test';
      const token = await registerAndLogin(app, email);
      const image = await makeValidJpegBuffer();
      const create = (): request.Test =>
        request(app.getHttpServer())
          .post('/api/v1/avatar')
          .set('Authorization', `Bearer ${token}`)
          .field('heightCm', '172')
          .attach('frontPhoto', image, 'front.jpg');

      await create().expect(202);
      await putConsent(token, false).expect(200);

      await create().expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/avatar')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      await prisma.avatar.updateMany({
        where: { user: { email } },
        data: { status: 'READY' },
      });
      await request(app.getHttpServer())
        .delete('/api/v1/avatar')
        .set('Authorization', `Bearer ${token}`)
        .expect(204);
    });
  });

  it('applies a result via the signed HTTP callback', async () => {
    const accessToken = await registerAndLogin(app, 'callback@e2e-avatar.test');
    const image = await makeValidJpegBuffer();
    await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .field('heightCm', '172')
      .attach('frontPhoto', image, 'front.jpg')
      .expect(202);

    const { id: userId } = await prisma.user.findUniqueOrThrow({
      where: { email: 'callback@e2e-avatar.test' },
      select: { id: true },
    });
    const job = await prisma.processingJob.findFirstOrThrow({
      where: { userId, type: 'avatar:generate' },
    });

    const envelope = {
      contractVersion: '1.0.0',
      jobId: job.id,
      type: 'avatar:generate',
      status: 'COMPLETED',
      entityId: job.entityId,
      result: makeAvatarResult(job),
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

    const updated = await prisma.avatar.findUniqueOrThrow({
      where: { id: job.entityId as string },
    });
    expect(updated.status).toBe('READY');
  });

  describe('the height a photo avatar needs (contract 1.3.0)', () => {
    const avatarRows = async (email: string): Promise<number> =>
      prisma.avatar.count({ where: { user: { email } } });
    const jobRows = async (email: string): Promise<number> =>
      prisma.processingJob.count({
        where: { userId: (await prisma.user.findUniqueOrThrow({ where: { email } })).id },
      });

    it('answers 400 AVATAR_HEIGHT_REQUIRED for photos with no height, and makes nothing', async () => {
      const email = 'photo-no-height@e2e-avatar.test';
      const token = await registerAndLogin(app, email);
      s3SendMock.mockClear();

      const res = await request(app.getHttpServer())
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${token}`)
        .attach('frontPhoto', await makeValidJpegBuffer(), 'front.jpg')
        .expect(400);

      expect(res.body.error.code).toBe('AVATAR_HEIGHT_REQUIRED');
      expect(await avatarRows(email)).toBe(0);
      expect(await jobRows(email)).toBe(0);
      expect(s3SendMock).not.toHaveBeenCalled();
    });

    it.each(['49', '251', 'tall', '-170'])(
      'answers 400 for a height of %s, and makes nothing',
      async (height) => {
        const email = `photo-bad-height-${height.replace(/\W/g, '')}@e2e-avatar.test`;
        const token = await registerAndLogin(app, email);

        await request(app.getHttpServer())
          .post('/api/v1/avatar')
          .set('Authorization', `Bearer ${token}`)
          .field('heightCm', height)
          .attach('frontPhoto', await makeValidJpegBuffer(), 'front.jpg')
          .expect(400);

        expect(await avatarRows(email)).toBe(0);
        expect(await jobRows(email)).toBe(0);
      },
    );

    it('sends the stated height to the worker in the job payload', async () => {
      const email = 'photo-height-payload@e2e-avatar.test';
      const token = await registerAndLogin(app, email);

      await request(app.getHttpServer())
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${token}`)
        .field('heightCm', '168.5')
        .attach('frontPhoto', await makeValidJpegBuffer(), 'front.jpg')
        .expect(202);

      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      const job = await prisma.processingJob.findFirstOrThrow({
        where: { userId: user.id, type: 'avatar:generate' },
        select: { payload: true },
      });
      expect((job.payload as { declaredHeightCm?: number }).declaredHeightCm).toBe(168.5);
    });
  });

  it('rejects a second create while the first is still GENERATING', async () => {
    const accessToken = await registerAndLogin(app, 'conflict@e2e-avatar.test');
    const image = await makeValidJpegBuffer();

    await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .field('heightCm', '172')
      .attach('frontPhoto', image, 'front.jpg')
      .expect(202);

    const conflictRes = await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .field('heightCm', '172')
      .attach('frontPhoto', image, 'front2.jpg')
      .expect(409);
    // Important finding #4: assert the documented error code, not just the bare status --
    // a regression in the HasErrorCode wiring would otherwise pass this suite silently.
    expect(conflictRes.body.error.code).toBe('AVATAR_NOT_READY');
  });

  it('returns 404 when no avatar exists yet', async () => {
    const accessToken = await registerAndLogin(app, 'not-found@e2e-avatar.test');
    const res = await request(app.getHttpServer())
      .get('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
    expect(res.body.error.code).toBe('AVATAR_NOT_FOUND');
  });

  it('deletes the avatar', async () => {
    const accessToken = await registerAndLogin(app, 'delete@e2e-avatar.test');
    const image = await makeValidJpegBuffer();
    await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .field('heightCm', '172')
      .attach('frontPhoto', image, 'front.jpg')
      .expect(202);

    await request(app.getHttpServer())
      .delete('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
  });

  describe('a failed attempt does not destroy the avatar the user already has', () => {
    async function seedReadyAvatar(email: string) {
      const accessToken = await registerAndLogin(app, email);
      const { id: userId } = await prisma.user.findUniqueOrThrow({
        where: { email },
        select: { id: true },
      });
      const avatar = await prisma.avatar.create({
        data: {
          userId,
          status: 'READY',
          meshKey: `users/${userId}/avatar/old/model.glb`,
          thumbnailKey: `users/${userId}/avatar/old/thumb.webp`,
          polyCount: 15000,
          processedAt: new Date('2026-10-01T10:00:00.000Z'),
        },
      });
      return { accessToken, userId, avatar };
    }

    it('keeps the old avatar READY and leaves no phantom job when a regeneration photo is rejected', async () => {
      const { accessToken, userId, avatar } = await seedReadyAvatar(
        'keep-bad-photo@e2e-avatar.test',
      );

      const res = await request(app.getHttpServer())
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .field('heightCm', '172')
        .attach('frontPhoto', Buffer.from('definitely not an image'), 'front.jpg')
        .expect(400);
      expect(res.body.error.code).toBe('FILE_INVALID_TYPE');

      const after = await request(app.getHttpServer())
        .get('/api/v1/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(after.body.data.status).toBe('READY');
      expect(after.body.data.meshUrl).toContain('old/model.glb');
      const row = await prisma.avatar.findUniqueOrThrow({ where: { id: avatar.id } });
      expect(row.errorMessage).toEqual(expect.any(String));

      const active = await request(app.getHttpServer())
        .get('/api/v1/jobs?status=active')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(active.body.data).toEqual([]);
      const aborted = await prisma.processingJob.findFirstOrThrow({
        where: { userId, type: 'avatar:generate' },
      });
      expect(aborted).toMatchObject({ status: 'FAILED', errorCode: 'ATTEMPT_ABORTED' });

      // ...and the user can simply try again.
      await request(app.getHttpServer())
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .field('heightCm', '172')
        .attach('frontPhoto', await makeValidJpegBuffer(), 'front.jpg')
        .expect(202);
    });

    it('marks a first-ever attempt FAILED when its photo is rejected (nothing to fall back to)', async () => {
      const accessToken = await registerAndLogin(app, 'first-bad-photo@e2e-avatar.test');
      await request(app.getHttpServer())
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .field('heightCm', '172')
        .attach('frontPhoto', Buffer.from('definitely not an image'), 'front.jpg')
        .expect(400);
      const res = await request(app.getHttpServer())
        .get('/api/v1/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(res.body.data.status).toBe('FAILED');
      expect(res.body.data.meshUrl).toBeNull();
    });

    it('keeps the old avatar READY when the worker reports the regeneration failed', async () => {
      const { accessToken, avatar } = await seedReadyAvatar('keep-worker-fail@e2e-avatar.test');
      const created = await request(app.getHttpServer())
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .field('heightCm', '172')
        .attach('frontPhoto', await makeValidJpegBuffer(), 'front.jpg')
        .expect(202);
      expect(created.body.data.status).toBe('GENERATING');
      const job = await prisma.processingJob.findFirstOrThrow({
        where: { entityId: avatar.id, type: 'avatar:generate' },
      });

      const rawBody = JSON.stringify({
        contractVersion: '1.1.0',
        jobId: job.id,
        type: 'avatar:generate',
        status: 'FAILED',
        entityId: avatar.id,
        result: null,
        error: {
          code: 'LANDMARKS_NOT_FOUND',
          message: 'We could not see your whole body.',
          retryable: false,
        },
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        workerVersion: 'e2e',
      });
      const timestamp = String(Math.floor(Date.now() / 1000));
      await request(app.getHttpServer())
        .post(`/internal/jobs/${job.id}/callback`)
        .set('Content-Type', 'application/json')
        .set('X-Serendeva-Timestamp', timestamp)
        .set('X-Serendeva-Signature', signCallback(timestamp, rawBody))
        .send(rawBody)
        .expect(200);

      const after = await request(app.getHttpServer())
        .get('/api/v1/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(after.body.data.status).toBe('READY');
      expect(after.body.data.meshUrl).toContain('old/model.glb');
      expect((await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe(
        'FAILED',
      );
    });
  });
});
