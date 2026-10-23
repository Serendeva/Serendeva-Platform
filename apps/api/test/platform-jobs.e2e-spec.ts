import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { S3Client } from '@aws-sdk/client-s3';
import { Queue, QueueEvents } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-platform.test';
const DAY = 86_400_000;
const JOB_OPTS = { removeOnComplete: true, removeOnFail: true } as const;
const TEST_TIMEOUT = 30_000;
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';

// Requires local Postgres + Redis (docker compose up -d postgres redis). Runs the real worker.
describe('Platform queue (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let queue: Queue;
  let events: QueueEvents;
  const previousFlag = process.env.PLATFORM_WORKER_ENABLED;
  const seededJobIds: string[] = [];
  const url = new URL(redisUrl);
  const connection = {
    host: url.hostname,
    port: Number(url.port) || 6379,
    username: url.username || undefined,
    password: url.password || undefined,
    maxRetriesPerRequest: null as null,
  };

  beforeAll(async () => {
    process.env.PLATFORM_WORKER_ENABLED = 'true';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(S3_CLIENT)
      .useValue(new S3Client({ region: 'auto', endpoint: 'http://localhost:1' }))
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    expect(app.get(ConfigService).get('platform.workerEnabled')).toBe(true);
    queue = new Queue('platform', { connection, prefix: process.env.QUEUE_PREFIX });
    events = new QueueEvents('platform', { connection, prefix: process.env.QUEUE_PREFIX });
    await events.waitUntilReady();
  });

  afterAll(async () => {
    // ProcessingJob has no foreign key to User, so deleting the user does not remove the seeded jobs.
    await prisma.processingJob.deleteMany({ where: { id: { in: seededJobIds } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
    await events.close();
    await queue.close();
    await app.close();
    if (previousFlag === undefined) delete process.env.PLATFORM_WORKER_ENABLED;
    else process.env.PLATFORM_WORKER_ENABLED = previousFlag;
  });

  it(
    'registers the nightly jobs:prune schedule once, however many times the API starts',
    async () => {
      const second = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(S3_CLIENT)
        .useValue(new S3Client({ region: 'auto', endpoint: 'http://localhost:1' }))
        .compile();
      const other = second.createNestApplication();
      await other.init();
      await other.close();

      const schedulers = await queue.getJobSchedulers();
      const prune = schedulers.filter((s) => s.key === 'jobs-prune-nightly');
      expect(prune).toHaveLength(1);
      expect(prune[0]).toMatchObject({ name: 'jobs:prune', pattern: '0 3 * * *', tz: 'UTC' });

      // The schedule produces exactly one waiting run, with the queue's default retry options.
      const delayed = (await queue.getDelayed()).filter((j) =>
        j.id?.startsWith('repeat:jobs-prune-nightly:'),
      );
      expect(delayed).toHaveLength(1);
      expect(delayed[0]?.opts.attempts).toBe(3);
    },
    TEST_TIMEOUT,
  );

  it(
    'drops a schedule that is no longer declared',
    async () => {
      await queue.upsertJobScheduler(
        'retired-job',
        { pattern: '0 1 * * *' },
        { name: 'jobs:prune' },
      );
      const sync = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(S3_CLIENT)
        .useValue(new S3Client({ region: 'auto', endpoint: 'http://localhost:1' }))
        .compile();
      const other = sync.createNestApplication();
      await other.init();
      // The sync runs in the background (startup must not wait for Redis), so wait for its effect.
      const deadline = Date.now() + 10_000;
      let keys = (await queue.getJobSchedulers()).flatMap((s) => (s ? [s.key] : []));
      while (keys.includes('retired-job') && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        keys = (await queue.getJobSchedulers()).flatMap((s) => (s ? [s.key] : []));
      }
      await other.close();

      expect(keys).not.toContain('retired-job');
      expect(keys).toContain('jobs-prune-nightly');
    },
    TEST_TIMEOUT,
  );

  it(
    'deletes old finished jobs and long-expired tokens, and keeps everything still in its window',
    async () => {
      const user = await prisma.user.create({
        data: { email: `prune-${Date.now()}${DOMAIN}`, firstName: 'P', lastName: 'Q' },
      });
      const job = (status: 'COMPLETED' | 'FAILED' | 'QUEUED', days: number) =>
        prisma.processingJob
          .create({
            data: {
              type: 'garment:process',
              status,
              contractVersion: '1.2.0',
              payload: { note: 'e2e-prune' },
              userId: user.id,
              queuedAt: new Date(Date.now() - days * DAY),
            },
            select: { id: true },
          })
          .then((row) => {
            seededJobIds.push(row.id);
            return row;
          });
      const token = (suffix: string, expiresInDays: number, revokedDaysAgo?: number) =>
        prisma.refreshToken.create({
          data: {
            tokenHash: `e2e-prune-${Date.now()}-${suffix}`,
            familyId: `fam-${suffix}`,
            userId: user.id,
            expiresAt: new Date(Date.now() + expiresInDays * DAY),
            revokedAt:
              revokedDaysAgo === undefined ? null : new Date(Date.now() - revokedDaysAgo * DAY),
          },
          select: { id: true },
        });

      const oldDone = await job('COMPLETED', 31);
      const oldFailed = await job('FAILED', 40);
      const recentDone = await job('COMPLETED', 29);
      const oldStuck = await job('QUEUED', 45);
      const expiredLong = await token('a', -8);
      const expiredRecently = await token('b', -6);
      // Revoked but not yet expired: kept, it is the evidence that revokes a family on replay.
      const revokedStillValid = await token('c', 10, 8);
      const revokedAndLongExpired = await token('d', -9, 10);
      const live = await token('e', 10);

      const added = await queue.add('jobs:prune', {}, JOB_OPTS);
      await added.waitUntilFinished(events, 15_000);

      const jobs = await prisma.processingJob.findMany({
        where: { id: { in: [oldDone, oldFailed, recentDone, oldStuck].map((j) => j.id) } },
        select: { id: true },
      });
      expect(jobs.map((j) => j.id).sort()).toEqual([recentDone.id, oldStuck.id].sort());

      const tokens = await prisma.refreshToken.findMany({
        where: { userId: user.id },
        select: { id: true },
      });
      expect(tokens.map((t) => t.id).sort()).toEqual(
        [expiredRecently.id, revokedStillValid.id, live.id].sort(),
      );
      expect(
        [expiredLong.id, revokedAndLongExpired.id].some((id) => tokens.some((t) => t.id === id)),
      ).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    'fails a job type nobody handles instead of retrying it',
    async () => {
      const added = await queue.add('no:such-job', {}, { removeOnComplete: true, attempts: 3 });
      await expect(added.waitUntilFinished(events, 15_000)).rejects.toThrow(/No platform handler/);
      const failed = await queue.getJob(added.id ?? '');
      expect(failed?.attemptsMade).toBe(1);
      await failed?.remove();
    },
    TEST_TIMEOUT,
  );
});
