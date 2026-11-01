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
import { S3_CLIENT, StorageService } from '../src/infrastructure/storage/storage.service';
import { OutfitService } from '../src/modules/outfit/outfit.service';

const DOMAIN = '@e2e-outfit.test';
const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';

interface Ctx {
  token: string;
  userId: string;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Outfits (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: StorageService;
  let seq = 0;
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const queuedJobIds = new Set<string>();

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const call = (ctx: Ctx, method: 'get' | 'post' | 'delete', path: string): request.Test =>
    http()[method](`/api/v1${path}`).set('Authorization', `Bearer ${ctx.token}`);

  async function newUser(): Promise<Ctx> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { token: res.body.data.accessToken as string, userId: id };
  }

  function seedGarment(userId: string, overrides: Record<string, unknown> = {}) {
    return prisma.garment.create({
      data: {
        userId,
        name: `Garment ${++seq}`,
        status: 'READY',
        category: 'TOP',
        originalImageKey: `users/${userId}/garments/orig-${seq}.jpg`,
        processedImageKey: `users/${userId}/garments/processed-${seq}.webp`,
        thumbnailKey: `users/${userId}/garments/thumb-${seq}.webp`,
        processedAt: new Date('2026-09-01T08:00:00.000Z'),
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
    storage = moduleRef.get(StorageService);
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
    vi.restoreAllMocks();
    const users = await prisma.user.findMany({
      where: { email: { contains: DOMAIN } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    if (ids.length > 0) await prisma.processingJob.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  it('requires authentication', async () => {
    await http()
      .post('/api/v1/outfits')
      .send({ garmentIds: ['g'] })
      .expect(401);
    await http().get('/api/v1/outfits').expect(401);
  });

  describe('create', () => {
    it('builds an outfit in request order with signed garment URLs and no raw keys', async () => {
      const me = await newUser();
      const top = await seedGarment(me.userId, { category: 'TOP' });
      const bottom = await seedGarment(me.userId, { category: 'BOTTOM' });
      const shoes = await seedGarment(me.userId, { category: 'FOOTWEAR' });

      const res = await call(me, 'post', '/outfits')
        .send({
          garmentIds: [shoes.id, top.id, bottom.id],
          name: ' Weekend ',
          occasion: 'CASUAL_OUTING',
        })
        .expect(201);

      expect(res.body.data).toMatchObject({
        name: 'Weekend',
        occasion: 'CASUAL_OUTING',
        source: 'WARDROBE',
        isSaved: true,
        isGenerated: false,
        matchScore: null,
        previewUrl: null,
      });
      expect(res.body.data.items.map((i: { garment: { id: string } }) => i.garment.id)).toEqual([
        shoes.id,
        top.id,
        bottom.id,
      ]);
      expect(res.body.data.items.map((i: { category: string }) => i.category)).toEqual([
        'FOOTWEAR',
        'TOP',
        'BOTTOM',
      ]);
      expect(res.body.data.items[0].garment.thumbnailUrl).toContain('thumb-');
      const body = JSON.stringify(res.body);
      // Only signed URLs may mention a storage path; no raw key field is ever returned.
      expect(res.body.data.items[0].garment.thumbnailUrl).toMatch(/^https?:\/\//);
      expect(res.body.data.items[0].garment.processedImageUrl).toMatch(/^https?:\/\//);
      expect(body).not.toMatch(/"userId"|"processedImageKey"|"thumbnailKey"/);
    });

    it("404s GARMENT_NOT_FOUND for another user's garment and creates nothing", async () => {
      const me = await newUser();
      const other = await newUser();
      const mine = await seedGarment(me.userId);
      const theirs = await seedGarment(other.userId);
      const res = await call(me, 'post', '/outfits')
        .send({ garmentIds: [mine.id, theirs.id] })
        .expect(404);
      expect(res.body.error.code).toBe('GARMENT_NOT_FOUND');
      expect(await prisma.outfit.count({ where: { userId: me.userId } })).toBe(0);
    });

    it('404s for an unknown garment id exactly like a foreign one (no enumeration)', async () => {
      const me = await newUser();
      const other = await newUser();
      const theirs = await seedGarment(other.userId);
      const foreign = await call(me, 'post', '/outfits')
        .send({ garmentIds: [theirs.id] })
        .expect(404);
      const unknown = await call(me, 'post', '/outfits')
        .send({ garmentIds: ['nope'] })
        .expect(404);
      expect(foreign.body.error.code).toBe(unknown.body.error.code);
      expect(foreign.body.error.message).toBe(unknown.body.error.message);
    });

    it.each([
      ['PROCESSING', { status: 'PROCESSING', processedImageKey: null }],
      ['FAILED', { status: 'FAILED' }],
      ['READY without a category', { category: null }],
    ])('409s GARMENT_NOT_READY for a %s garment and creates nothing', async (_label, override) => {
      const me = await newUser();
      const ok = await seedGarment(me.userId);
      const notReady = await seedGarment(me.userId, override);
      const res = await call(me, 'post', '/outfits')
        .send({ garmentIds: [ok.id, notReady.id] })
        .expect(409);
      expect(res.body.error.code).toBe('GARMENT_NOT_READY');
      expect(await prisma.outfit.count({ where: { userId: me.userId } })).toBe(0);
    });

    it.each([
      ['no garments', { garmentIds: [] }],
      ['duplicate garments', { garmentIds: ['a', 'a'] }],
      ['13 garments', { garmentIds: Array.from({ length: 13 }, (_, i) => `g${i}`) }],
      ['a client-chosen owner', { garmentIds: ['a'], userId: 'someone' }],
      ['a client-chosen source', { garmentIds: ['a'], source: 'VENDOR' }],
    ])('400s on %s and persists nothing', async (_label, body) => {
      const me = await newUser();
      const res = await call(me, 'post', '/outfits').send(body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await prisma.outfit.count({ where: { userId: me.userId } })).toBe(0);
    });

    it('maps a garment deleted between the ownership check and the insert to GARMENT_NOT_FOUND (real FK error)', async () => {
      const me = await newUser();
      const garment = await seedGarment(me.userId);
      // The ownership check sees the garment, but it is gone by the time the outfit is inserted.
      // (Spy on the service step, not on a Prisma delegate: restoring a delegate spy breaks later tests.)
      vi.spyOn(
        app.get(OutfitService) as unknown as {
          loadReadyGarments: () => Promise<{ id: string; category: string }[]>;
        },
        'loadReadyGarments',
      ).mockImplementationOnce(async () => {
        await prisma.garment.delete({ where: { id: garment.id } });
        return [{ id: garment.id, category: 'TOP' }];
      });
      const res = await call(me, 'post', '/outfits')
        .send({ garmentIds: [garment.id] })
        .expect(404);
      expect(res.body.error.code).toBe('GARMENT_NOT_FOUND');
      expect(await prisma.outfit.count({ where: { userId: me.userId } })).toBe(0);
    });

    it('enforces the 500-outfit cap', async () => {
      const me = await newUser();
      const garment = await seedGarment(me.userId);
      await prisma.outfit.createMany({
        data: Array.from({ length: 500 }, () => ({ userId: me.userId })),
      });
      const res = await call(me, 'post', '/outfits')
        .send({ garmentIds: [garment.id] })
        .expect(400);
      expect(res.body.error.code).toBe('OUTFIT_LIMIT_EXCEEDED');
    });
  });

  describe('read', () => {
    it("lists newest first with filters and pagination, only the caller's", async () => {
      const me = await newUser();
      const other = await newUser();
      const garment = await seedGarment(me.userId);
      const otherGarment = await seedGarment(other.userId);
      const first = await call(me, 'post', '/outfits')
        .send({ garmentIds: [garment.id], occasion: 'WORK' })
        .expect(201);
      const second = await call(me, 'post', '/outfits')
        .send({ garmentIds: [garment.id] })
        .expect(201);
      await call(other, 'post', '/outfits')
        .send({ garmentIds: [otherGarment.id] })
        .expect(201);

      const all = await call(me, 'get', '/outfits').expect(200);
      expect(all.body.data.map((o: { id: string }) => o.id)).toEqual([
        second.body.data.id,
        first.body.data.id,
      ]);
      expect(all.body.meta.pagination).toMatchObject({ total: 2, totalPages: 1 });

      const work = await call(me, 'get', '/outfits?occasion=WORK').expect(200);
      expect(work.body.data.map((o: { id: string }) => o.id)).toEqual([first.body.data.id]);

      const unsaved = await call(me, 'get', '/outfits?isSaved=false').expect(200);
      expect(unsaved.body.data).toEqual([]);

      const page2 = await call(me, 'get', '/outfits?pageSize=1&page=2').expect(200);
      expect(page2.body.data.map((o: { id: string }) => o.id)).toEqual([first.body.data.id]);
    });

    it('gets one outfit and gives a foreign or unknown id the same 404', async () => {
      const me = await newUser();
      const other = await newUser();
      const theirGarment = await seedGarment(other.userId);
      const theirs = await call(other, 'post', '/outfits')
        .send({ garmentIds: [theirGarment.id] })
        .expect(201);
      const mineGarment = await seedGarment(me.userId);
      const mine = await call(me, 'post', '/outfits')
        .send({ garmentIds: [mineGarment.id] })
        .expect(201);

      await call(me, 'get', `/outfits/${mine.body.data.id}`).expect(200);
      const foreign = await call(me, 'get', `/outfits/${theirs.body.data.id}`).expect(404);
      const unknown = await call(me, 'get', '/outfits/nope').expect(404);
      expect(foreign.body.error.code).toBe('OUTFIT_NOT_FOUND');
      expect(foreign.body.error.message).toBe(unknown.body.error.message);
    });
  });

  describe('delete', () => {
    it("removes the outfit, its cached try-on renders and its R2 folder; not another user's", async () => {
      const me = await newUser();
      const other = await newUser();
      const garment = await seedGarment(me.userId);
      const created = await call(me, 'post', '/outfits')
        .send({ garmentIds: [garment.id] })
        .expect(201);
      const outfitId = created.body.data.id as string;
      const avatar = await prisma.avatar.create({
        data: { userId: me.userId, status: 'READY', meshKey: 'm.glb', processedAt: new Date() },
      });
      await prisma.tryOnRender.create({
        data: {
          userId: me.userId,
          avatarId: avatar.id,
          outfitId,
          output: 'BOTH',
          pose: 'FRONT_STANDING',
          contentHash: 'h',
          previewKey: `users/${me.userId}/outfits/${outfitId}/try-on/j/preview.webp`,
          jobId: 'j',
        },
      });
      const deletePrefix = vi.spyOn(storage, 'deletePrefix');

      await call(other, 'delete', `/outfits/${outfitId}`).expect(404);
      expect(deletePrefix).not.toHaveBeenCalled();
      expect(await prisma.outfit.count({ where: { id: outfitId } })).toBe(1);

      await call(me, 'delete', `/outfits/${outfitId}`).expect(204);
      expect(deletePrefix).toHaveBeenCalledWith(`users/${me.userId}/outfits/${outfitId}/`);
      expect(await prisma.outfit.count({ where: { id: outfitId } })).toBe(0);
      expect(await prisma.outfitItem.count({ where: { outfitId } })).toBe(0);
      expect(await prisma.tryOnRender.count({ where: { outfitId } })).toBe(0);
      await call(me, 'delete', `/outfits/${outfitId}`).expect(404);
    });

    it('keeps the outfit when R2 cleanup fails, so the delete can be retried', async () => {
      const me = await newUser();
      const garment = await seedGarment(me.userId);
      const created = await call(me, 'post', '/outfits')
        .send({ garmentIds: [garment.id] })
        .expect(201);
      vi.spyOn(storage, 'deletePrefix').mockRejectedValueOnce(new Error('r2 unavailable'));
      await call(me, 'delete', `/outfits/${created.body.data.id}`).expect(500);
      expect(await prisma.outfit.count({ where: { id: created.body.data.id } })).toBe(1);
      await call(me, 'delete', `/outfits/${created.body.data.id}`).expect(204);
    });
  });

  describe('garment lifecycle and try-on', () => {
    it('keeps the outfit (with fewer items) when one garment is deleted, and an emptied outfit cannot render', async () => {
      const me = await newUser();
      const a = await seedGarment(me.userId);
      const b = await seedGarment(me.userId);
      const created = await call(me, 'post', '/outfits')
        .send({ garmentIds: [a.id, b.id] })
        .expect(201);
      const outfitId = created.body.data.id as string;

      await call(me, 'delete', `/wardrobe/garments/${a.id}`).expect(204);
      const afterOne = await call(me, 'get', `/outfits/${outfitId}`).expect(200);
      expect(
        afterOne.body.data.items.map((i: { garment: { id: string } }) => i.garment.id),
      ).toEqual([b.id]);

      await call(me, 'delete', `/wardrobe/garments/${b.id}`).expect(204);
      const empty = await call(me, 'get', `/outfits/${outfitId}`).expect(200);
      expect(empty.body.data.items).toEqual([]);

      await prisma.avatar.create({
        data: { userId: me.userId, status: 'READY', meshKey: 'm.glb', processedAt: new Date() },
      });
      const res = await call(me, 'post', '/avatar/try-on').send({ outfitId }).expect(409);
      expect(res.body.error.code).toBe('OUTFIT_NOT_READY');
    });

    it('removes the render files of a try-on that finishes AFTER its outfit was deleted', async () => {
      const me = await newUser();
      const avatar = await prisma.avatar.create({
        data: { userId: me.userId, status: 'READY', meshKey: 'm.glb', processedAt: new Date() },
      });
      const garment = await seedGarment(me.userId);
      const created = await call(me, 'post', '/outfits')
        .send({ garmentIds: [garment.id] })
        .expect(201);
      const outfitId = created.body.data.id as string;
      const queued = await call(me, 'post', '/avatar/try-on').send({ outfitId }).expect(202);
      const jobId = queued.body.data.jobId as string;
      queuedJobIds.add(jobId);

      await call(me, 'delete', `/outfits/${outfitId}`).expect(204);
      const deletePrefix = vi.spyOn(storage, 'deletePrefix');

      // The worker had already uploaded the render when the outfit disappeared.
      const folder = `users/${me.userId}/outfits/${outfitId}/try-on/${jobId}/`;
      const rawBody = JSON.stringify({
        contractVersion: '1.1.0',
        jobId,
        type: 'avatar:render-try-on',
        status: 'COMPLETED',
        entityId: outfitId,
        result: {
          avatarId: avatar.id,
          outfitId,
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

      expect(deletePrefix).toHaveBeenCalledWith(folder);
      expect((await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe(
        'COMPLETED',
      );
      expect(await prisma.tryOnRender.count({ where: { userId: me.userId } })).toBe(0);
    });

    it('a created outfit can be rendered end to end (try-on queued)', async () => {
      const me = await newUser();
      await prisma.avatar.create({
        data: { userId: me.userId, status: 'READY', meshKey: 'm.glb', processedAt: new Date() },
      });
      const garment = await seedGarment(me.userId);
      const created = await call(me, 'post', '/outfits')
        .send({ garmentIds: [garment.id] })
        .expect(201);
      const res = await call(me, 'post', '/avatar/try-on')
        .send({ outfitId: created.body.data.id })
        .expect(202);
      queuedJobIds.add(res.body.data.jobId as string);
      expect(res.body.data.status).toBe('QUEUED');
    });
  });
});
