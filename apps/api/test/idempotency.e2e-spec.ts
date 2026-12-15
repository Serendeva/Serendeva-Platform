import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { S3Client } from '@aws-sdk/client-s3';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import {
  DELETE_IF_EQUALS_SCRIPT,
  IdempotencyService,
} from '../src/common/idempotency/idempotency.service';
import { QueueService } from '../src/infrastructure/queue/queue.service';
import { CacheService } from '../src/infrastructure/cache/cache.service';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-idempotency.test';

interface Ctx {
  token: string;
  userId: string;
}

const jpeg = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 400, height: 400, channels: 3, background: { r, g, b } } })
    .jpeg()
    .toBuffer();

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Idempotency-Key (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cache: CacheService;
  let store: IdempotencyService;
  let seq = 0;
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const newKey = (): string => `e2e-${Date.now()}-${++seq}-aaaa`;

  async function newUser(): Promise<Ctx> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { token: res.body.data.accessToken as string, userId: id };
  }

  const seedGarment = (userId: string, category = 'TOP') =>
    prisma.garment.create({
      data: {
        userId,
        name: `Garment ${++seq}`,
        status: 'READY',
        category: category as never,
        originalImageKey: `users/${userId}/garments/orig-${seq}.jpg`,
        processedImageKey: `users/${userId}/garments/processed-${seq}.webp`,
        thumbnailKey: `users/${userId}/garments/thumb-${seq}.webp`,
        processedAt: new Date('2026-09-01T08:00:00.000Z'),
      },
    });

  const createOutfit = (ctx: Ctx, key: string | null, garmentIds: string[]): request.Test => {
    const req = http().post('/api/v1/outfits').set('Authorization', `Bearer ${ctx.token}`);
    return (key === null ? req : req.set('Idempotency-Key', key)).send({ garmentIds });
  };

  const upload = (ctx: Ctx, key: string | null, image: Buffer): request.Test => {
    const req = http()
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${ctx.token}`);
    return (key === null ? req : req.set('Idempotency-Key', key)).attach('image', image, 'a.jpg');
  };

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
    cache = moduleRef.get(CacheService);
    store = moduleRef.get(IdempotencyService);
    // Nothing here needs a worker, and a job left on the shared `garment` / `avatar` queues would be
    // picked up by the stub workers of other e2e files running at the same time. The ProcessingJob rows
    // are still created, which is what these tests count.
    vi.spyOn(moduleRef.get(QueueService), 'enqueue').mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app?.close();
  });

  afterEach(async () => {
    const users = await prisma.user.findMany({
      where: { email: { contains: DOMAIN } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    for (const id of ids) {
      const keys = await cache.client.keys(`idem:${id}:*`);
      if (keys.length > 0) await cache.client.del(...keys);
    }
    if (ids.length > 0) {
      await prisma.processingJob.deleteMany({ where: { userId: { in: ids } } });
    }
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  describe('POST /outfits', () => {
    it('answers a retry with the first outfit and creates only one', async () => {
      const me = await newUser();
      const [a, b] = [await seedGarment(me.userId), await seedGarment(me.userId, 'BOTTOM')];
      const key = newKey();

      const first = await createOutfit(me, key, [a.id, b.id]).expect(201);
      const retry = await createOutfit(me, key, [a.id, b.id]).expect(201);

      expect(retry.body).toEqual(first.body);
      expect(retry.headers['idempotent-replayed']).toBe('true');
      expect(first.headers['idempotent-replayed']).toBeUndefined();
      expect(await prisma.outfit.count({ where: { userId: me.userId } })).toBe(1);
    });

    it('refuses the same key for a different outfit', async () => {
      const me = await newUser();
      const [a, b, c] = [
        await seedGarment(me.userId),
        await seedGarment(me.userId, 'BOTTOM'),
        await seedGarment(me.userId, 'FOOTWEAR'),
      ];
      const key = newKey();
      await createOutfit(me, key, [a.id, b.id]).expect(201);
      const res = await createOutfit(me, key, [a.id, c.id]).expect(409);
      expect(res.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
      expect(await prisma.outfit.count({ where: { userId: me.userId } })).toBe(1);
    });

    it('creates one outfit when the same request arrives twice at once', async () => {
      const me = await newUser();
      const [a, b] = [await seedGarment(me.userId), await seedGarment(me.userId, 'BOTTOM')];
      const key = newKey();

      const results = await Promise.all([
        createOutfit(me, key, [a.id, b.id]).then((r) => r),
        createOutfit(me, key, [a.id, b.id]).then((r) => r),
      ]);

      for (const r of results) {
        const ok = r.status === 201;
        const inProgress = r.status === 409 && r.body.error.code === 'IDEMPOTENCY_IN_PROGRESS';
        expect(ok || inProgress).toBe(true);
      }
      expect(results.some((r) => r.status === 201)).toBe(true);
      expect(await prisma.outfit.count({ where: { userId: me.userId } })).toBe(1);
    });

    it('lets a corrected request reuse the key after a failed one', async () => {
      const me = await newUser();
      const other = await newUser();
      const mine = await seedGarment(me.userId);
      const theirs = await seedGarment(other.userId);
      const mine2 = await seedGarment(me.userId, 'BOTTOM');
      const key = newKey();

      await createOutfit(me, key, [mine.id, theirs.id]).expect(404);
      const ok = await createOutfit(me, key, [mine.id, mine2.id]).expect(201);

      expect(ok.headers['idempotent-replayed']).toBeUndefined();
      expect(await prisma.outfit.count({ where: { userId: me.userId } })).toBe(1);
    });

    it('does nothing special without the header', async () => {
      const me = await newUser();
      const [a, b] = [await seedGarment(me.userId), await seedGarment(me.userId, 'BOTTOM')];
      await createOutfit(me, null, [a.id, b.id]).expect(201);
      await createOutfit(me, null, [a.id, b.id]).expect(201);
      expect(await prisma.outfit.count({ where: { userId: me.userId } })).toBe(2);
    });

    it('rejects a malformed key', async () => {
      const me = await newUser();
      const a = await seedGarment(me.userId);
      const res = await createOutfit(me, 'bad key', [a.id]).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /wardrobe/garments', () => {
    it('answers a retry with the first garment and queues only one job', async () => {
      const me = await newUser();
      const image = await jpeg(120, 60, 200);
      const key = newKey();

      const first = await upload(me, key, image).expect(202);
      const retry = await upload(me, key, image).expect(202);

      expect(retry.body.data.id).toBe(first.body.data.id);
      expect(retry.headers['idempotent-replayed']).toBe('true');
      expect(await prisma.garment.count({ where: { userId: me.userId } })).toBe(1);
      expect(await prisma.processingJob.count({ where: { userId: me.userId } })).toBe(1);
    });

    it('refuses the same key for a different photo', async () => {
      const me = await newUser();
      const key = newKey();
      await upload(me, key, await jpeg(120, 60, 200)).expect(202);
      const res = await upload(me, key, await jpeg(10, 200, 30)).expect(409);
      expect(res.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
      expect(await prisma.garment.count({ where: { userId: me.userId } })).toBe(1);
    });

    it('does nothing special without the header', async () => {
      const me = await newUser();
      const image = await jpeg(120, 60, 200);
      await upload(me, null, image).expect(202);
      await upload(me, null, image).expect(202);
      expect(await prisma.garment.count({ where: { userId: me.userId } })).toBe(2);
    });
  });

  describe('POST /avatar', () => {
    const createAvatar = (
      ctx: Ctx,
      key: string | null,
      field: string,
      image: Buffer,
    ): request.Test => {
      // A photo avatar states a height (contract 1.3.0). It is part of the request, so it is the same on every call.
      const req = http()
        .post('/api/v1/avatar')
        .set('Authorization', `Bearer ${ctx.token}`)
        .field('heightCm', '172');
      return (key === null ? req : req.set('Idempotency-Key', key)).attach(field, image, 'p.jpg');
    };

    // POST /avatar needs body-data consent.
    const consentedUser = async (): Promise<Ctx> => {
      const me = await newUser();
      await http()
        .put('/api/v1/users/me/consents/body-data')
        .set('Authorization', `Bearer ${me.token}`)
        .send({ granted: true })
        .expect(200);
      return me;
    };

    it('answers a retry with the first avatar and queues only one generation job', async () => {
      const me = await consentedUser();
      const image = await jpeg(120, 60, 200);
      const key = newKey();

      const first = await createAvatar(me, key, 'frontPhoto', image).expect(202);
      const retry = await createAvatar(me, key, 'frontPhoto', image).expect(202);

      expect(retry.body.data.id).toBe(first.body.data.id);
      expect(retry.headers['idempotent-replayed']).toBe('true');
      expect(
        await prisma.processingJob.count({ where: { userId: me.userId, type: 'avatar:generate' } }),
      ).toBe(1);
    });

    it('treats the same photo sent under another form field as a different request', async () => {
      const me = await consentedUser();
      const image = await jpeg(120, 60, 200);
      const key = newKey();
      await createAvatar(me, key, 'frontPhoto', image).expect(202);
      const res = await createAvatar(me, key, 'sidePhoto', image).expect(409);
      expect(res.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    });
  });

  // The Lua compare-and-set / compare-and-delete only exist in real Redis, so they are proven here.
  describe('ownership of a record (real Redis scripts)', () => {
    const begin = async (userId: string, key: string): Promise<string> => {
      const begun = await store.begin(userId, key, 'fp');
      if (begun.kind !== 'proceed') throw new Error('expected to win the key');
      return begun.token;
    };

    it('a slow request that lost its marker cannot overwrite or delete the retry that took over', async () => {
      const me = await newUser();
      const key = newKey();
      const redisKey = `idem:${me.userId}:${key}`;
      const slow = await begin(me.userId, key);
      await cache.client.del(redisKey); // the 120 s marker expired
      const fresh = await begin(me.userId, key);

      await store.abandon(me.userId, key, slow);
      expect(await cache.client.exists(redisKey)).toBe(1);

      await store.complete(me.userId, key, fresh, 'fp', { id: 'second' });
      await store.complete(me.userId, key, slow, 'fp', { id: 'first' });
      await store.abandon(me.userId, key, slow);

      await expect(store.begin(me.userId, key, 'fp')).resolves.toEqual({
        kind: 'replay',
        body: { id: 'second' },
      });
      expect(await cache.client.ttl(redisKey)).toBeGreaterThan(86_000);
    });

    it('a request whose marker expired, with nobody taking over, still stores its response', async () => {
      const me = await newUser();
      const key = newKey();
      const token = await begin(me.userId, key);
      await cache.client.del(`idem:${me.userId}:${key}`); // the 120 s marker expired
      await store.complete(me.userId, key, token, 'fp', { id: 'late' });
      await expect(store.begin(me.userId, key, 'fp')).resolves.toEqual({
        kind: 'replay',
        body: { id: 'late' },
      });
    });

    it('the cleanup of an unreadable value only deletes exactly that value', async () => {
      const me = await newUser();
      const redisKey = `idem:${me.userId}:${newKey()}`;
      await cache.client.set(redisKey, 'newer-marker', 'EX', 60);

      expect(await cache.client.eval(DELETE_IF_EQUALS_SCRIPT, 1, redisKey, 'older-garbage')).toBe(
        0,
      );
      expect(await cache.client.get(redisKey)).toBe('newer-marker');

      expect(await cache.client.eval(DELETE_IF_EQUALS_SCRIPT, 1, redisKey, 'newer-marker')).toBe(1);
      expect(await cache.client.exists(redisKey)).toBe(0);
    });

    it('takes over a key that holds an unreadable value', async () => {
      const me = await newUser();
      const key = newKey();
      await cache.client.set(`idem:${me.userId}:${key}`, '{not json', 'EX', 60);
      await expect(store.begin(me.userId, key, 'fp')).resolves.toMatchObject({ kind: 'proceed' });
    });

    it('the owner can still finish and release its own record', async () => {
      const me = await newUser();
      const [k1, k2] = [newKey(), newKey()];
      const t1 = await begin(me.userId, k1);
      await store.complete(me.userId, k1, t1, 'fp', { id: 'x' });
      await expect(store.begin(me.userId, k1, 'fp')).resolves.toEqual({
        kind: 'replay',
        body: { id: 'x' },
      });
      const t2 = await begin(me.userId, k2);
      await store.abandon(me.userId, k2, t2);
      expect(await cache.client.exists(`idem:${me.userId}:${k2}`)).toBe(0);
    });
  });

  it("never replays one user's response to another user using the same key", async () => {
    const [u1, u2] = [await newUser(), await newUser()];
    const [g1, h1] = [await seedGarment(u1.userId), await seedGarment(u1.userId, 'BOTTOM')];
    const [g2, h2] = [await seedGarment(u2.userId), await seedGarment(u2.userId, 'BOTTOM')];
    const key = newKey();
    const mine = await createOutfit(u1, key, [g1.id, h1.id]).expect(201);
    const theirs = await createOutfit(u2, key, [g2.id, h2.id]).expect(201);
    expect(theirs.headers['idempotent-replayed']).toBeUndefined();
    expect(theirs.body.data.id).not.toBe(mine.body.data.id);
  });
});
