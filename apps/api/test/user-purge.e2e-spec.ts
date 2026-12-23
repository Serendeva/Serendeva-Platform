import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SUSPENSION_RETENTION_DAYS } from '@serendeva/types';
import { Test } from '@nestjs/testing';
import { S3Client } from '@aws-sdk/client-s3';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { CacheService } from '../src/infrastructure/cache/cache.service';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT, StorageService } from '../src/infrastructure/storage/storage.service';
import { WorkerStorageService } from '../src/infrastructure/storage/worker-storage.service';
import { UserPurgeHandler } from '../src/modules/platform/handlers/user-purge.handler';

const DOMAIN = '@e2e-purge.test';
const DAY = 86_400_000;
const PASSWORD = 'SecureP@ss123';
const TOMBSTONE_SECRET = 'e2e-tombstone-secret-0123456789abcdef';
const tombstoneHash = (email: string): string =>
  createHmac('sha256', TOMBSTONE_SECRET).update(email.toLowerCase()).digest('hex');

// Requires local Postgres + Redis (docker compose up -d postgres redis). R2 is stubbed.
describe('user:purge (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: CacheService['client'];
  let handler: UserPurgeHandler;
  let deletePrefix: ReturnType<typeof vi.fn>;
  let workerDeletePrefix: ReturnType<typeof vi.fn>;
  let seq = 0;
  const hashes: string[] = [];
  const previousSecret = process.env.TOMBSTONE_HMAC_SECRET;

  beforeAll(async () => {
    process.env.TOMBSTONE_HMAC_SECRET = TOMBSTONE_SECRET;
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
    // The purge also clears the worker's bucket (the same one when there is one bucket).
    workerDeletePrefix = vi.fn(async () => undefined);
    vi.spyOn(moduleRef.get(WorkerStorageService), 'deletePrefix').mockImplementation(
      workerDeletePrefix,
    );
  });

  afterEach(async () => {
    deletePrefix.mockClear();
    workerDeletePrefix.mockClear();
    const users = await prisma.user.findMany({
      where: { email: { endsWith: DOMAIN } },
      select: { id: true },
    });
    await prisma.processingJob.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
    await prisma.catalogEvent.deleteMany({ where: { vendorId: { startsWith: 'e2e-purge' } } });
    await prisma.vendor.deleteMany({ where: { slug: { startsWith: 'e2e-purge' } } });
    // Only this file's own tombstones: the table may hold real ones in a shared database.
    await prisma.deletedAccount.deleteMany({ where: { emailHash: { in: hashes.splice(0) } } });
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
    hashes.push(tombstoneHash(email));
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
    await prisma.userPreference.create({
      data: { userId: user.id, key: 'preferred_styles', value: ['CASUAL'] },
    });
    // A day's general plan and an event's plan on the same date: the slot indexes must not get in the way.
    const planned = await prisma.outfit.create({ data: { userId: user.id, name: 'Planned' } });
    const plannedEvent = await prisma.calendarEvent.create({
      data: { userId: user.id, title: 'Dinner', startAt: new Date('2026-11-08T19:00:00Z') },
    });
    await prisma.outfitSchedule.createMany({
      data: [
        { userId: user.id, outfitId: planned.id, date: new Date('2026-11-08') },
        {
          userId: user.id,
          outfitId: planned.id,
          date: new Date('2026-11-08'),
          calendarEventId: plannedEvent.id,
        },
      ],
    });
    await redis.set(`rl:login-fail:${user.id}`, '3', 'EX', 60);
    await redis.set(`auth:pwreset:${user.id}`, 'h', 'EX', 60);
    await redis.set(`auth:verify:${user.id}`, 'h', 'EX', 60);
    await redis.set('rl:login-fail:someone-else', 'keep', 'EX', 60);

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

    // Scoped to this file's own account: a full scan would also erase whatever else the shared
    // database holds that happens to be due.
    await expect(handler.purgeUser(user.id, new Date())).resolves.toBe(true);

    expect(await exists(user.id)).toBe(false);
    expect(await prisma.garment.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.refreshToken.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.processingJob.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.userPreference.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.outfitSchedule.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.calendarEvent.count({ where: { userId: user.id } })).toBe(0);

    // Vendor aggregates keep the event, but it no longer points at anyone.
    const kept = await prisma.catalogEvent.findUniqueOrThrow({ where: { id: event.id } });
    expect(kept.userId).toBeNull();

    expect(deletePrefix).toHaveBeenCalledWith(`users/${user.id}/`);
    expect(deletePrefix).toHaveBeenCalledWith(`tmp/body-photos/${user.id}/`);
    expect(deletePrefix).toHaveBeenCalledWith(`tmp/exports/${user.id}/`);
    expect(workerDeletePrefix).toHaveBeenCalledWith(`users/${user.id}/`);
    expect(workerDeletePrefix).toHaveBeenCalledWith(`tmp/body-photos/${user.id}/`);

    expect(await redis.exists(`rl:login-fail:${user.id}`)).toBe(0);
    expect(await redis.exists(`auth:pwreset:${user.id}`)).toBe(0);
    expect(await redis.exists(`auth:verify:${user.id}`)).toBe(0);
    expect(await redis.exists('rl:login-fail:someone-else')).toBe(1);
    await redis.del('rl:login-fail:someone-else');

    // The tombstone holds a keyed hash and a date, and no email.
    const tombstone = await prisma.deletedAccount.findUniqueOrThrow({
      where: { emailHash: tombstoneHash(user.email) },
    });
    expect(JSON.stringify(tombstone)).not.toContain(user.email);
    expect(tombstone.emailHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('leaves alone an account still inside its 30 days, an active account, and one never deleted', async () => {
    const waiting = await makeUser({ daysSinceRequest: 29 });
    const active = await makeUser({ active: true });
    const reactivated = await makeUser({ active: true, daysSinceRequest: 40 });

    for (const account of [waiting, active, reactivated]) {
      await expect(handler.purgeUser(account.id, new Date())).resolves.toBe(false);
    }

    expect(await exists(waiting.id)).toBe(true);
    expect(await exists(active.id)).toBe(true);
    expect(await exists(reactivated.id)).toBe(true);
    expect(deletePrefix).not.toHaveBeenCalledWith(`users/${waiting.id}/`);
  });

  it('erases a suspended account whose deletion came due, and never one with no request (#310)', async () => {
    const leaving = await makeUser({ daysSinceRequest: 31 });
    const suspendedOnly = await makeUser({});
    await prisma.user.updateMany({
      where: { id: { in: [leaving.id, suspendedOnly.id] } },
      data: { suspendedAt: new Date() },
    });

    await expect(handler.purgeUser(leaving.id, new Date())).resolves.toBe(true);
    await expect(handler.purgeUser(suspendedOnly.id, new Date())).resolves.toBe(false);

    expect(await exists(leaving.id)).toBe(false);
    expect(await exists(suspendedOnly.id)).toBe(true);
  });

  it('erases an account suspended for more than 12 months, and keeps a younger suspension (#315)', async () => {
    const stale = await makeUser({});
    const recent = await makeUser({});
    const liftedLongAgo = await makeUser({ active: true });
    await prisma.user.update({
      where: { id: stale.id },
      data: { suspendedAt: new Date(Date.now() - (SUSPENSION_RETENTION_DAYS + 1) * DAY) },
    });
    await prisma.user.update({
      where: { id: recent.id },
      data: { suspendedAt: new Date(Date.now() - (SUSPENSION_RETENTION_DAYS - 1) * DAY) },
    });

    // One account at a time: the run itself (purgeDue) would also reach other suites' accounts in a
    // shared test database. purgeUser applies the same "due" rule in its claim.
    await expect(handler.purgeUser(stale.id, new Date())).resolves.toBe(true);
    await expect(handler.purgeUser(recent.id, new Date())).resolves.toBe(false);
    await expect(handler.purgeUser(liftedLongAgo.id, new Date())).resolves.toBe(false);

    expect(await exists(stale.id)).toBe(false);
    expect(await exists(recent.id)).toBe(true);
    expect(await exists(liftedLongAgo.id)).toBe(true);
    expect(deletePrefix).toHaveBeenCalledWith(`users/${stale.id}/`);
  });

  it('finishes an account an earlier run claimed and then crashed on', async () => {
    const user = await makeUser({ daysSinceRequest: 35 });
    await prisma.user.update({
      where: { id: user.id },
      data: { purgeStartedAt: new Date(Date.now() - 2 * 3_600_000) },
    });
    await expect(handler.purgeUser(user.id, new Date())).resolves.toBe(true);
    expect(await exists(user.id)).toBe(false);
  });

  it('does not touch an account another run claimed a moment ago', async () => {
    const user = await makeUser({ daysSinceRequest: 35 });
    await prisma.user.update({ where: { id: user.id }, data: { purgeStartedAt: new Date() } });
    await expect(handler.purgeUser(user.id, new Date())).resolves.toBe(false);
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
