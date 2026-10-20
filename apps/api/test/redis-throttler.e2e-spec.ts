import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { S3Client } from '@aws-sdk/client-s3';
import Redis from 'ioredis';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { CacheService } from '../src/infrastructure/cache/cache.service';
import { RedisThrottlerStorage } from '../src/infrastructure/cache/redis-throttler.storage';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const PREFIX = `e2e-throttle-${process.pid}-${Date.now()}`;

// Requires local Redis (docker compose up -d redis). Real Lua, real expiry, two "instances".
describe('RedisThrottlerStorage (real Redis)', () => {
  const redis = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const instance = (): RedisThrottlerStorage =>
    new RedisThrottlerStorage({ client: redis } as unknown as CacheService);
  const storages: RedisThrottlerStorage[] = [];
  const make = (): RedisThrottlerStorage => {
    const s = instance();
    storages.push(s);
    return s;
  };
  let seq = 0;
  const key = (): string => `${PREFIX}-${++seq}`;

  afterEach(async () => {
    const keys = await redis.keys(`rl:http:{*${PREFIX}*`);
    if (keys.length > 0) await redis.del(...keys);
  });

  afterAll(async () => {
    storages.forEach((s) => s.onApplicationShutdown());
    redis.disconnect();
  });

  it('allows exactly `limit` requests, then blocks', async () => {
    const s = make();
    const k = key();
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await s.increment(k, 60_000, 5, 60_000, 'default'));
    expect(results.map((r) => r.isBlocked)).toEqual([false, false, false, false, false, true]);
    expect(results.map((r) => r.totalHits).slice(0, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(results[5]?.timeToBlockExpire).toBeGreaterThan(0);
    expect(results[5]?.timeToBlockExpire).toBeLessThanOrEqual(60);
  });

  it('counts exactly under concurrency (no lost updates)', async () => {
    const s = make();
    const k = key();
    const results = await Promise.all(
      Array.from({ length: 60 }, () => s.increment(k, 60_000, 1000, 60_000, 'default')),
    );
    const hits = results.map((r) => r.totalHits).sort((a, b) => a - b);
    expect(hits).toEqual(Array.from({ length: 60 }, (_v, i) => i + 1));
  });

  it('is shared between API instances (two storages over one Redis)', async () => {
    const [a, b] = [make(), make()];
    const k = key();
    for (let i = 0; i < 3; i++) await a.increment(k, 60_000, 5, 60_000, 'default');
    const fromB = await b.increment(k, 60_000, 5, 60_000, 'default');
    expect(fromB.totalHits).toBe(4);
    await b.increment(k, 60_000, 5, 60_000, 'default');
    expect((await a.increment(k, 60_000, 5, 60_000, 'default')).isBlocked).toBe(true);
  });

  it('keeps keys and throttler names apart', async () => {
    const s = make();
    const [k1, k2] = [key(), key()];
    await s.increment(k1, 60_000, 5, 60_000, 'default');
    await s.increment(k1, 60_000, 5, 60_000, 'default');
    expect((await s.increment(k2, 60_000, 5, 60_000, 'default')).totalHits).toBe(1);
    expect((await s.increment(k1, 60_000, 5, 60_000, 'strict')).totalHits).toBe(1);
  });

  it('starts a fresh window after the ttl', async () => {
    const s = make();
    const k = key();
    await s.increment(k, 300, 5, 300, 'default');
    await s.increment(k, 300, 5, 300, 'default');
    await new Promise((r) => setTimeout(r, 400));
    expect((await s.increment(k, 300, 5, 300, 'default')).totalHits).toBe(1);
  });

  it('lifts the block after blockDuration and counts from zero again', async () => {
    const s = make();
    const k = key();
    for (let i = 0; i < 3; i++) await s.increment(k, 60_000, 2, 300, 'default');
    expect((await s.increment(k, 60_000, 2, 300, 'default')).isBlocked).toBe(true);
    await new Promise((r) => setTimeout(r, 400));
    const after = await s.increment(k, 60_000, 2, 300, 'default');
    expect(after).toMatchObject({ isBlocked: false, totalHits: 1 });
  });

  it('puts an expiry on every key it creates (no counters that live forever)', async () => {
    const s = make();
    const k = key();
    await s.increment(k, 60_000, 5, 60_000, 'default');
    const [redisKey] = await redis.keys(`rl:http:{*${k}}`);
    expect(await redis.pttl(redisKey ?? '')).toBeGreaterThan(0);
  });
});

describe('rate limiting over HTTP with the Redis storage (real app)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cache: CacheService;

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
          client.send = vi.fn(async () => ({})) as unknown as typeof client.send;
          return client;
        },
      })
      // The test runner defaults to in-memory throttling (THROTTLE_STORAGE=memory); this file opts in.
      .overrideProvider(ThrottlerStorage)
      .useFactory({
        inject: [CacheService],
        factory: (c: CacheService) => new RedisThrottlerStorage(c),
      })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
    cache = moduleRef.get(CacheService);
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: '@e2e-throttle.test' } } });
    const keys = await cache.client.keys('rl:http:*');
    if (keys.length > 0) await cache.client.del(...keys);
    await app?.close();
  });

  it('returns 429 with Retry-After once a route limit is exceeded, with the counters held in Redis', async () => {
    const keysBefore = await cache.client.keys('rl:http:*');
    if (keysBefore.length > 0) await cache.client.del(...keysBefore);

    const login = (): request.Test =>
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@e2e-throttle.test', password: 'Wrong-Passw0rd!' });

    const statuses: number[] = [];
    let last: request.Response | undefined;
    for (let i = 0; i < 6; i++) {
      last = await login();
      statuses.push(last.status);
    }

    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
    expect(last?.headers['retry-after']).toBeDefined();
    expect(last?.body.error.code).toBe('RATE_LIMITED');
    expect((await cache.client.keys('rl:http:*')).length).toBeGreaterThan(0);
  });
});
