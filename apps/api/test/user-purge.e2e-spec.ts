import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { S3Client } from '@aws-sdk/client-s3';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { CacheService } from '../src/infrastructure/cache/cache.service';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT, StorageService } from '../src/infrastructure/storage/storage.service';
import { UserPurgeHandler } from '../src/modules/platform/handlers/user-purge.handler';

const DOMAIN = '@e2e-purge.test';
const DAY = 86_400_000;
const PASSWORD = 'SecureP@ss123';

// Requires local Postgres + Redis (docker compose up -d postgres redis). R2 is stubbed.
describe('user:purge (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: CacheService['client'];
  let handler: UserPurgeHandler;
  let deletePrefix: ReturnType<typeof vi.fn>;
  let seq = 0;
  const previousSecret = process.env.TOMBSTONE_HMAC_SECRET;

  beforeAll(async () => {
    process.env.TOMBSTONE_HMAC_SECRET = 'e2e-tombstone-secret';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(S3_CLIENT)
      .useValue(new S3Client({ region: 'auto', endpoint: 'http://localhost:1' }))
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
    redis = moduleRef.get(CacheService).client;
    handler = moduleRef.get(UserPurgeHandler);
    deletePrefix = vi.fn(async () => undefined);
    vi.spyOn(moduleRef.get(StorageService), 'deletePrefix').mockImplementation(deletePrefix);
  });

  afterEach(async () => {
    deletePrefix.mockClear();
    const users = await prisma.user.findMany({
      where: { email: { endsWith: DOMAIN } },
      select: { id: true },
    });
    await prisma.processingJob.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
    await prisma.catalogEvent.deleteMany({ where: { vendorId: { startsWith: 'e2e-purge' } } });
    await prisma.vendor.deleteMany({ where: { slug: { startsWith: 'e2e-purge' } } });
    await prisma.deletedAccount.deleteMany({});
  });

  afterAll(async () => {
    if (previousSecret === undefined) delete process.env.TOMBSTONE_HMAC_SECRET;
    else process.env.TOMBSTONE_HMAC_SECRET = previousSecret;
    await app?.close();
  });

  async function makeUser(opts: {
    daysSinceRequest?: number;
    active?: boolean;
  }): Promise<{ id: string; email: string }> {
    const email = `Purge${Date.now()}-${++seq}${DOMAIN}`;
    return prisma.user.create({
      data: {
        email: email.toLowerCase(),
        firstName: 'P',
        lastName: 'Q',
        isActive: opts.active ?? false,
        deletionRequestedAt:
          opts.daysSinceRequest === undefined
            ? null
            : new Date(Date.now() - opts.daysSinceRequest * DAY),
      },
      select: { id: true, email: true },
    });
  }

  const exists = async (id: string): Promise<boolean> =>
    (await prisma.user.count({ where: { id } })) === 1;

  it('erases an account 31 days after its deletion request, and everything that hangs off it', async () => {
    const user = await makeUser({ daysSinceRequest: 31 });
    await prisma.garment.create({
      data: { userId: user.id, originalImageKey: `users/${user.id}/garments/g1/original.jpg` },
    });
    await prisma.refreshToken.create({
      data: {
        tokenHash: `purge-${Date.now()}`,
        familyId: 'fam',
        userId: user.id,
        expiresAt: new Date(Date.now() + DAY),
      },
    });
    await prisma.processingJob.create({
      data: { type: 'garment:process', contractVersion: '1.2.0', payload: {}, userId: user.id },
    });
    await redis.set(`idem:${user.id}:abc`, 'x', 'EX', 60);
    await redis.set(`cache:wardrobe:${user.id}:list:p1`, 'x', 'EX', 60);
    await redis.set(`rl:login-fail:${user.id}`, '3', 'EX', 60);
    await redis.set('idem:someone-else:abc', 'keep', 'EX', 60);

    const vendor = await prisma.vendor.create({
      data: { name: 'V', slug: `e2e-purge-${Date.now()}`, contactEmail: 'v@e2e-purge.test' },
    });
    const item = await prisma.catalogItem.create({
      data: {
        vendorId: vendor.id,
        name: 'Coat',
        category: 'OUTERWEAR',
        price: '10.00',
        productUrl: 'https://shop.test/coat',
        imageKey: 'catalog/coat.webp',
        availableSizes: ['M'],
      },
    });
    const event = await prisma.catalogEvent.create({
      data: {
        catalogItemId: item.id,
        vendorId: `e2e-purge-${vendor.id}`,
        type: 'IMPRESSION',
        userId: user.id,
      },
    });

    const result = await handler.purgeDue(new Date());

    expect(result.purged).toBeGreaterThanOrEqual(1);
    expect(result.failed).toBe(0);
    expect(await exists(user.id)).toBe(false);
    expect(await prisma.garment.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.refreshToken.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.processingJob.count({ where: { userId: user.id } })).toBe(0);

    // Vendor aggregates keep the event, but it no longer points at anyone.
    const kept = await prisma.catalogEvent.findUniqueOrThrow({ where: { id: event.id } });
    expect(kept.userId).toBeNull();

    expect(deletePrefix).toHaveBeenCalledWith(`users/${user.id}/`);
    expect(deletePrefix).toHaveBeenCalledWith(`tmp/body-photos/${user.id}/`);
    expect(deletePrefix).toHaveBeenCalledWith(`tmp/exports/${user.id}/`);

    expect(await redis.exists(`idem:${user.id}:abc`)).toBe(0);
    expect(await redis.exists(`cache:wardrobe:${user.id}:list:p1`)).toBe(0);
    expect(await redis.exists(`rl:login-fail:${user.id}`)).toBe(0);
    expect(await redis.exists('idem:someone-else:abc')).toBe(1);
    await redis.del('idem:someone-else:abc');

    // The tombstone holds a keyed hash and a date, and no email.
    const tombstones = await prisma.deletedAccount.findMany({});
    expect(tombstones).toHaveLength(1);
    expect(JSON.stringify(tombstones)).not.toContain(user.email);
    expect(tombstones[0]?.emailHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('leaves alone an account still inside its 30 days, an active account, and one never deleted', async () => {
    const waiting = await makeUser({ daysSinceRequest: 29 });
    const active = await makeUser({ active: true });
    const reactivated = await makeUser({ active: true, daysSinceRequest: 40 });

    await handler.purgeDue(new Date());

    expect(await exists(waiting.id)).toBe(true);
    expect(await exists(active.id)).toBe(true);
    expect(await exists(reactivated.id)).toBe(true);
    expect(deletePrefix).not.toHaveBeenCalledWith(`users/${waiting.id}/`);
  });

  it('finishes an account an earlier run claimed and then crashed on', async () => {
    const user = await makeUser({ daysSinceRequest: 35 });
    await prisma.user.update({
      where: { id: user.id },
      data: { purgeStartedAt: new Date(Date.now() - 2 * 3_600_000) },
    });
    await handler.purgeDue(new Date());
    expect(await exists(user.id)).toBe(false);
  });

  it('does not touch an account another run claimed a moment ago', async () => {
    const user = await makeUser({ daysSinceRequest: 35 });
    await prisma.user.update({ where: { id: user.id }, data: { purgeStartedAt: new Date() } });
    await handler.purgeDue(new Date());
    expect(await exists(user.id)).toBe(true);
    expect(deletePrefix).not.toHaveBeenCalledWith(`users/${user.id}/`);
  });

  it('cannot be undone by signing in once the purge has claimed the account', async () => {
    const email = `Purge${Date.now()}-${++seq}${DOMAIN}`.toLowerCase();
    const registered = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, firstName: 'A', lastName: 'B' })
      .expect(201);
    expect(registered.body.data.accessToken).toBeDefined();
    await prisma.user.update({
      where: { email },
      data: {
        isActive: false,
        deletionRequestedAt: new Date(Date.now() - 31 * DAY),
        purgeStartedAt: new Date(),
      },
    });

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(401);
    const row = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(row.isActive).toBe(false);
  });
});
