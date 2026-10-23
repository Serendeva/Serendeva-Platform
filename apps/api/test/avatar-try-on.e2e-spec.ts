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
import { JobResultService } from '../src/infrastructure/queue/job-result.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-tryon.test';
const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';

interface Ctx {
  token: string;
  userId: string;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('POST /avatar/try-on (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seq = 0;
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const queuedJobIds = new Set<string>();

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const tryOn = (ctx: Ctx, body: Record<string, unknown>): request.Test =>
    http().post('/api/v1/avatar/try-on').set('Authorization', `Bearer ${ctx.token}`).send(body);

  async function newUser(): Promise<Ctx> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { token: res.body.data.accessToken as string, userId: id };
  }

  async function seedAvatar(userId: string, overrides: Record<string, unknown> = {}) {
    return prisma.avatar.create({
      data: {
        userId,
        status: 'READY',
        meshKey: `users/${userId}/avatar/model.glb`,
        processedAt: new Date('2026-10-01T10:00:00.000Z'),
        ...overrides,
      },
    });
  }

  async function seedGarment(userId: string, overrides: Record<string, unknown> = {}) {
    return prisma.garment.create({
      data: {
        userId,
        status: 'READY',
        category: 'TOP',
        originalImageKey: `users/${userId}/garments/orig.jpg`,
        processedImageKey: `users/${userId}/garments/processed-${++seq}.webp`,
        processedAt: new Date('2026-09-01T08:00:00.000Z'),
        ...overrides,
      },
    });
  }

  async function seedOutfit(userId: string, garmentIds: string[]) {
    return prisma.outfit.create({
      data: {
        userId,
        items: { create: garmentIds.map((garmentId) => ({ garmentId, category: 'TOP' })) },
      },
    });
  }

  /** Whether BullMQ (Redis) still holds the job -- i.e. whether a worker could still pick it up. */
  async function isInQueue(jobId: string): Promise<boolean> {
    const url = new URL(redisUrl);
    const queue = new Queue('avatar', {
      prefix: process.env.QUEUE_PREFIX,
      connection: { host: url.hostname, port: Number(url.port) || 6379 },
    });
    try {
      return (await queue.getJob(jobId)) !== undefined;
    } finally {
      await queue.close();
    }
  }

  /** User + READY avatar + one READY garment + an outfit wearing it. */
  async function readyScenario() {
    const ctx = await newUser();
    const avatar = await seedAvatar(ctx.userId);
    const garment = await seedGarment(ctx.userId);
    const outfit = await seedOutfit(ctx.userId, [garment.id]);
    return { ctx, avatar, garment, outfit };
  }

  function resultFor(userId: string, avatarId: string, outfitId: string, jobId: string) {
    return {
      avatarId,
      outfitId,
      previewKey: `users/${userId}/outfits/${outfitId}/try-on/${jobId}/preview.webp`,
      sceneKey: `users/${userId}/outfits/${outfitId}/try-on/${jobId}/scene.glb`,
      thumbnailKey: null,
      modelVersion: 'e2e-1',
      fileSizeBytes: 1234,
      durationMs: 1500,
    };
  }

  /** Delivers a worker result through the signed HTTP callback channel. */
  async function deliver(
    jobId: string,
    outfitId: string,
    status: 'COMPLETED' | 'FAILED',
    result: unknown,
  ): Promise<void> {
    const rawBody = JSON.stringify({
      contractVersion: '1.1.0',
      jobId,
      type: 'avatar:render-try-on',
      status,
      entityId: outfitId,
      result: status === 'COMPLETED' ? result : null,
      error: status === 'FAILED' ? { code: 'RENDER_FAILED', message: 'x', retryable: false } : null,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'e2e-callback@1.0.0',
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
  }

  /** Request a render, deliver the worker result, and return the job id. */
  async function renderOnce(
    s: Awaited<ReturnType<typeof readyScenario>>,
    body: Record<string, unknown> = {},
  ): Promise<string> {
    const res = await tryOn(s.ctx, { outfitId: s.outfit.id, ...body }).expect(202);
    const jobId = res.body.data.jobId as string;
    queuedJobIds.add(jobId);
    await deliver(
      jobId,
      s.outfit.id,
      'COMPLETED',
      resultFor(s.ctx.userId, s.avatar.id, s.outfit.id, jobId),
    );
    return jobId;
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
          // No bucket in tests: deletes list nothing. Signed URLs are computed locally.
          client.send = vi.fn(async () => ({
            Contents: [],
            IsTruncated: false,
          })) as unknown as typeof client.send;
          return client;
        },
      })
      // Register and try-on are @Throttle'd; this suite makes far more calls than production limits allow.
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
    // Nothing consumes the shared avatar queue in this suite: remove the jobs we enqueued.
    const url = new URL(redisUrl);
    const queue = new Queue('avatar', {
      prefix: process.env.QUEUE_PREFIX,
      connection: {
        host: url.hostname,
        port: Number(url.port) || 6379,
        username: url.username || undefined,
        password: url.password || undefined,
      },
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
    // Avatars, garments, outfits, items, renders, tokens all cascade from the user.
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  describe('preconditions', () => {
    it('404s AVATAR_NOT_FOUND when the user has no avatar', async () => {
      const ctx = await newUser();
      const res = await tryOn(ctx, { outfitId: 'whatever' }).expect(404);
      expect(res.body.error.code).toBe('AVATAR_NOT_FOUND');
    });

    it('409s AVATAR_NOT_READY while the avatar is still generating', async () => {
      const ctx = await newUser();
      await seedAvatar(ctx.userId, { status: 'GENERATING', meshKey: null, processedAt: null });
      const res = await tryOn(ctx, { outfitId: 'whatever' }).expect(409);
      expect(res.body.error.code).toBe('AVATAR_NOT_READY');
    });

    it("404s OUTFIT_NOT_FOUND for another user's outfit and enqueues nothing", async () => {
      const owner = await readyScenario();
      const other = await newUser();
      await seedAvatar(other.userId);
      const res = await tryOn(other, { outfitId: owner.outfit.id }).expect(404);
      expect(res.body.error.code).toBe('OUTFIT_NOT_FOUND');
      expect(await prisma.processingJob.count({ where: { userId: other.userId } })).toBe(0);
    });

    it('409s OUTFIT_NOT_READY when no garment in the outfit is renderable', async () => {
      const ctx = await newUser();
      await seedAvatar(ctx.userId);
      const garment = await seedGarment(ctx.userId, {
        status: 'PROCESSING',
        processedImageKey: null,
      });
      const outfit = await seedOutfit(ctx.userId, [garment.id]);
      const res = await tryOn(ctx, { outfitId: outfit.id }).expect(409);
      expect(res.body.error.code).toBe('OUTFIT_NOT_READY');
    });

    it('400s on invalid options', async () => {
      const s = await readyScenario();
      await tryOn(s.ctx, { outfitId: s.outfit.id, pose: 'SITTING' }).expect(400);
    });
  });

  describe('render lifecycle', () => {
    it('queues a render (202), stores the job, then serves the cached render (200)', async () => {
      const s = await readyScenario();
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      const jobId = res.body.data.jobId as string;
      queuedJobIds.add(jobId);
      expect(res.body.data).toMatchObject({ status: 'QUEUED', estimatedSeconds: 30 });

      const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(job).toMatchObject({
        type: 'avatar:render-try-on',
        status: 'QUEUED',
        userId: s.ctx.userId,
        entityType: 'outfit',
        entityId: s.outfit.id,
      });
      expect(job.inputHash).toMatch(/^[0-9a-f]{64}$/);
      expect(job.payload).toMatchObject({ avatarId: s.avatar.id, outfitId: s.outfit.id });

      // The job is really on the BullMQ queue, wrapped in the contract envelope.
      const url = new URL(redisUrl);
      const queue = new Queue('avatar', {
        prefix: process.env.QUEUE_PREFIX,
        connection: { host: url.hostname, port: Number(url.port) || 6379 },
      });
      try {
        const queued = await queue.getJob(jobId);
        expect(queued?.data).toMatchObject({ jobId, userId: s.ctx.userId });
        expect(queued?.data.data).toMatchObject({ outfitId: s.outfit.id });
      } finally {
        await queue.close();
      }

      await deliver(
        jobId,
        s.outfit.id,
        'COMPLETED',
        resultFor(s.ctx.userId, s.avatar.id, s.outfit.id, jobId),
      );
      expect((await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe(
        'COMPLETED',
      );

      const cached = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(200);
      expect(cached.body.data).toMatchObject({
        avatarId: s.avatar.id,
        outfitId: s.outfit.id,
        cached: true,
        sceneUrl: expect.stringContaining('scene.glb'),
        thumbnailUrl: null,
      });
      expect(cached.body.data.previewUrl).toContain('preview.webp');
      expect(await prisma.processingJob.count({ where: { userId: s.ctx.userId } })).toBe(1);
    });

    it('is idempotent when the same result is delivered twice', async () => {
      const s = await readyScenario();
      const jobId = await renderOnce(s);
      await deliver(
        jobId,
        s.outfit.id,
        'COMPLETED',
        resultFor(s.ctx.userId, s.avatar.id, s.outfit.id, jobId),
      );
      expect(await prisma.tryOnRender.count({ where: { userId: s.ctx.userId } })).toBe(1);
    });

    it('does not cache a FAILED render and lets the user retry', async () => {
      const s = await readyScenario();
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      queuedJobIds.add(res.body.data.jobId as string);
      await deliver(res.body.data.jobId as string, s.outfit.id, 'FAILED', null);
      expect(await prisma.tryOnRender.count({ where: { userId: s.ctx.userId } })).toBe(0);
      const retry = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      queuedJobIds.add(retry.body.data.jobId as string);
    });

    it('still completes the job (no crash, no cache row) when the outfit is deleted mid-flight', async () => {
      const s = await readyScenario();
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      const jobId = res.body.data.jobId as string;
      queuedJobIds.add(jobId);
      await prisma.outfit.delete({ where: { id: s.outfit.id } });
      await deliver(
        jobId,
        s.outfit.id,
        'COMPLETED',
        resultFor(s.ctx.userId, s.avatar.id, s.outfit.id, jobId),
      );
      expect((await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe(
        'COMPLETED',
      );
      expect(await prisma.tryOnRender.count({ where: { userId: s.ctx.userId } })).toBe(0);
    });
  });

  describe('cache invalidation', () => {
    it('misses when the options change', async () => {
      const s = await readyScenario();
      await renderOnce(s);
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id, output: 'PREVIEW' }).expect(202);
      queuedJobIds.add(res.body.data.jobId as string);
    });

    it('keeps one cached render per option set instead of evicting on alternation', async () => {
      const s = await readyScenario();
      await renderOnce(s); // BOTH / FRONT_STANDING
      await renderOnce(s, { output: 'PREVIEW' });
      expect(await prisma.tryOnRender.count({ where: { userId: s.ctx.userId } })).toBe(2);

      const both = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(200);
      const preview = await tryOn(s.ctx, { outfitId: s.outfit.id, output: 'PREVIEW' }).expect(200);
      expect(both.body.data.cached).toBe(true);
      expect(preview.body.data.cached).toBe(true);
    });

    it('misses when the avatar is regenerated (same mesh key, newer processedAt)', async () => {
      const s = await readyScenario();
      await renderOnce(s);
      await prisma.avatar.update({
        where: { id: s.avatar.id },
        data: { processedAt: new Date('2026-10-17T10:00:00.000Z') },
      });
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      queuedJobIds.add(res.body.data.jobId as string);
    });

    it('misses when a garment is reprocessed in place (R2 keys are fixed per garment)', async () => {
      const s = await readyScenario();
      await renderOnce(s);
      await prisma.garment.update({
        where: { id: s.garment.id },
        data: { processedAt: new Date('2026-10-10T08:00:00.000Z') },
      });
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      queuedJobIds.add(res.body.data.jobId as string);
    });

    it('misses when the outfit gains an item', async () => {
      const s = await readyScenario();
      await renderOnce(s);
      const extra = await seedGarment(s.ctx.userId);
      await prisma.outfitItem.create({
        data: { outfitId: s.outfit.id, garmentId: extra.id, category: 'BOTTOM' },
      });
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      queuedJobIds.add(res.body.data.jobId as string);
    });

    it('serves the first cached render again only while nothing changed', async () => {
      const s = await readyScenario();
      await renderOnce(s);
      await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(200);
      await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(200);
    });
  });

  describe('concurrency and limits', () => {
    it('lets exactly one of two simultaneous identical requests through', async () => {
      const s = await readyScenario();
      const [a, b] = await Promise.all([
        tryOn(s.ctx, { outfitId: s.outfit.id }),
        tryOn(s.ctx, { outfitId: s.outfit.id }),
      ]);
      const statuses = [a.status, b.status].sort();
      expect(statuses).toEqual([202, 409]);
      const loser = a.status === 409 ? a : b;
      expect(loser.body.error.code).toBe('JOB_ALREADY_ACTIVE');
      const winner = a.status === 202 ? a : b;
      queuedJobIds.add(winner.body.data.jobId as string);
      expect(await prisma.processingJob.count({ where: { userId: s.ctx.userId } })).toBe(1);
    });

    it('never lets simultaneous requests for different outfits exceed the per-user cap', async () => {
      const ctx = await newUser();
      await seedAvatar(ctx.userId);
      const outfits = [];
      for (let i = 0; i < 6; i++) {
        const garment = await seedGarment(ctx.userId);
        outfits.push(await seedOutfit(ctx.userId, [garment.id]));
      }
      const responses = await Promise.all(outfits.map((o) => tryOn(ctx, { outfitId: o.id })));
      for (const r of responses)
        if (r.status === 202) queuedJobIds.add(r.body.data.jobId as string);

      const accepted = responses.filter((r) => r.status === 202).length;
      const limited = responses.filter((r) => r.status === 429);
      // Exactly the cap: none overshoot, and none are wrongly turned away by retry contention.
      expect(accepted).toBe(3);
      expect(limited).toHaveLength(3);
      for (const r of limited) expect(r.body.error.code).toBe('JOB_QUEUE_LIMIT');
      expect(
        await prisma.processingJob.count({
          where: { userId: ctx.userId, status: { in: ['QUEUED', 'PROCESSING'] } },
        }),
      ).toBe(accepted);
    });

    it('429s the 4th render once three are in flight, but a 3rd-slot user is unaffected', async () => {
      const ctx = await newUser();
      await seedAvatar(ctx.userId);
      for (let i = 0; i < 3; i++) {
        const garment = await seedGarment(ctx.userId);
        const outfit = await seedOutfit(ctx.userId, [garment.id]);
        const ok = await tryOn(ctx, { outfitId: outfit.id }).expect(202);
        queuedJobIds.add(ok.body.data.jobId as string);
      }
      const garment = await seedGarment(ctx.userId);
      const fourth = await seedOutfit(ctx.userId, [garment.id]);
      const res = await tryOn(ctx, { outfitId: fourth.id }).expect(429);
      expect(res.body.error.code).toBe('JOB_QUEUE_LIMIT');
    });

    it('frees quota held by lost jobs on OTHER outfits, even ones that no longer exist', async () => {
      const ctx = await newUser();
      await seedAvatar(ctx.userId);
      const outfits = [];
      for (let i = 0; i < 4; i++) {
        const garment = await seedGarment(ctx.userId);
        outfits.push(await seedOutfit(ctx.userId, [garment.id]));
      }
      const [a, b, c, d] = outfits as [
        (typeof outfits)[0],
        (typeof outfits)[0],
        (typeof outfits)[0],
        (typeof outfits)[0],
      ];
      const jobIds: string[] = [];
      for (const outfit of [a, b, c]) {
        const res = await tryOn(ctx, { outfitId: outfit.id }).expect(202);
        jobIds.push(res.body.data.jobId as string);
      }
      jobIds.forEach((id) => queuedJobIds.add(id));
      await tryOn(ctx, { outfitId: d.id }).expect(429);

      // The worker died: all three jobs are overdue, and one of their outfits was since deleted.
      await prisma.processingJob.updateMany({
        where: { id: { in: jobIds } },
        data: { status: 'PROCESSING', startedAt: new Date(Date.now() - 16 * 60_000) },
      });
      await prisma.outfit.delete({ where: { id: c.id } });

      const res = await tryOn(ctx, { outfitId: d.id }).expect(202);
      queuedJobIds.add(res.body.data.jobId as string);
      const reaped = await prisma.processingJob.findMany({ where: { id: { in: jobIds } } });
      expect(reaped.map((j) => j.status)).toEqual(['FAILED', 'FAILED', 'FAILED']);
      expect(reaped.every((j) => j.errorCode === 'TIMED_OUT')).toBe(true);
    });

    it('does NOT reap a job that is merely waiting in a long queue, or one that just started', async () => {
      const s = await readyScenario();
      const first = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      const jobId = first.body.data.jobId as string;
      queuedJobIds.add(jobId);

      // Queued for 20 minutes behind other users' work: slow, not lost.
      await prisma.processingJob.update({
        where: { id: jobId },
        data: { queuedAt: new Date(Date.now() - 20 * 60_000) },
      });
      await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(409);

      // Queued a long time ago but only started a minute ago: the clock runs from the start.
      await prisma.processingJob.update({
        where: { id: jobId },
        data: { status: 'PROCESSING', startedAt: new Date(Date.now() - 60_000) },
      });
      await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(409);
      expect((await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe(
        'PROCESSING',
      );
    });

    it('reaps a job that sat QUEUED for over an hour (worker never picked it up)', async () => {
      const s = await readyScenario();
      const first = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      const staleId = first.body.data.jobId as string;
      queuedJobIds.add(staleId);
      await prisma.processingJob.update({
        where: { id: staleId },
        data: { queuedAt: new Date(Date.now() - 61 * 60_000) },
      });
      const second = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      queuedJobIds.add(second.body.data.jobId as string);
      expect(
        (await prisma.processingJob.findUniqueOrThrow({ where: { id: staleId } })).errorCode,
      ).toBe('TIMED_OUT');
    });

    it('fails a job that has been running for over 15 minutes so the outfit can be re-rendered', async () => {
      const s = await readyScenario();
      const first = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      const staleId = first.body.data.jobId as string;
      queuedJobIds.add(staleId);
      await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(409);

      await prisma.processingJob.update({
        where: { id: staleId },
        data: { status: 'PROCESSING', startedAt: new Date(Date.now() - 16 * 60_000) },
      });
      const second = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      queuedJobIds.add(second.body.data.jobId as string);

      const stale = await prisma.processingJob.findUniqueOrThrow({ where: { id: staleId } });
      expect(stale).toMatchObject({ status: 'FAILED', errorCode: 'TIMED_OUT' });
      // ...and it was pulled out of BullMQ, so no worker renders it for nothing.
      expect(await isInQueue(staleId)).toBe(false);
      expect(await isInQueue(second.body.data.jobId as string)).toBe(true);
    });
  });

  describe('JobResultService.markProcessing (real database)', () => {
    it('moves a QUEUED job to PROCESSING and stamps when it started', async () => {
      const s = await readyScenario();
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      const jobId = res.body.data.jobId as string;
      queuedJobIds.add(jobId);
      const before = Date.now();

      await app.get(JobResultService).markProcessing(jobId);

      const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(job.status).toBe('PROCESSING');
      expect(job.startedAt?.getTime()).toBeGreaterThanOrEqual(before - 1000);
    });

    it('refreshes startedAt for a retried attempt while still PROCESSING', async () => {
      const s = await readyScenario();
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(202);
      const jobId = res.body.data.jobId as string;
      queuedJobIds.add(jobId);
      await prisma.processingJob.update({
        where: { id: jobId },
        data: { status: 'PROCESSING', startedAt: new Date(Date.now() - 10 * 60_000) },
      });

      await app.get(JobResultService).markProcessing(jobId);

      const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(Date.now() - (job.startedAt?.getTime() ?? 0)).toBeLessThan(60_000);
    });

    it('can never reopen a finished job (a late `active` event is a no-op)', async () => {
      const s = await readyScenario();
      const jobId = await renderOnce(s);
      const before = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(before.status).toBe('COMPLETED');

      await app.get(JobResultService).markProcessing(jobId);

      const after = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(after.status).toBe('COMPLETED');
      expect(after.startedAt?.getTime()).toBe(before.startedAt?.getTime());
    });

    it('ignores an unknown job id', async () => {
      await expect(
        app.get(JobResultService).markProcessing('no_such_job'),
      ).resolves.toBeUndefined();
    });
  });

  describe('outfit data integrity', () => {
    it('deleting a garment removes its outfit items but keeps the outfit', async () => {
      const s = await readyScenario();
      await http()
        .delete(`/api/v1/wardrobe/garments/${s.garment.id}`)
        .set('Authorization', `Bearer ${s.ctx.token}`)
        .expect(204);
      expect(await prisma.outfitItem.count({ where: { outfitId: s.outfit.id } })).toBe(0);
      expect(await prisma.outfit.count({ where: { id: s.outfit.id } })).toBe(1);
      // ...and the now-empty outfit simply cannot be rendered.
      const res = await tryOn(s.ctx, { outfitId: s.outfit.id }).expect(409);
      expect(res.body.error.code).toBe('OUTFIT_NOT_READY');
    });

    it('deleting a user with outfits, garments and cached renders succeeds (account purge path)', async () => {
      const s = await readyScenario();
      await renderOnce(s);
      await prisma.processingJob.deleteMany({ where: { userId: s.ctx.userId } });
      await expect(prisma.user.delete({ where: { id: s.ctx.userId } })).resolves.toBeDefined();
      expect(await prisma.outfit.count({ where: { userId: s.ctx.userId } })).toBe(0);
      expect(await prisma.tryOnRender.count({ where: { userId: s.ctx.userId } })).toBe(0);
    });
  });

  it('requires authentication', async () => {
    await http().post('/api/v1/avatar/try-on').send({ outfitId: 'x' }).expect(401);
  });
});
