import type { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { S3Client } from '@aws-sdk/client-s3';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { QueueService, type QueueJobSnapshot } from '../src/infrastructure/queue/queue.service';
import { S3_CLIENT, StorageService } from '../src/infrastructure/storage/storage.service';
import { AssetsSweepOrphansHandler } from '../src/modules/platform/handlers/assets-sweep-orphans.handler';

const DOMAIN = '@e2e-sweep.test';
const MIN = 60_000;
const HOUR = 60 * MIN;

// Requires local Postgres + Redis (docker compose up -d postgres redis). R2 and BullMQ's view of a job
// are stubbed; every query runs against the real database, scoped to this file's own accounts.
describe('assets:sweep-orphans (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let handler: AssetsSweepOrphansHandler;
  let deletePrefix: ReturnType<typeof vi.fn>;
  let inspectJob: ReturnType<typeof vi.fn>;
  let seq = 0;
  const events: Array<{ jobId: string; userId: string }> = [];
  const onJobEnded = (e: { jobId: string; userId: string }): void => {
    events.push(e);
  };
  const missing: QueueJobSnapshot = { state: 'missing' };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(S3_CLIENT)
      .useValue(new S3Client({ region: 'auto', endpoint: 'http://localhost:1' }))
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = moduleRef.get(PrismaService);
    handler = moduleRef.get(AssetsSweepOrphansHandler);
    deletePrefix = vi.fn(async () => undefined);
    vi.spyOn(moduleRef.get(StorageService), 'deletePrefix').mockImplementation(deletePrefix);
    inspectJob = vi.fn(async (): Promise<QueueJobSnapshot> => missing);
    vi.spyOn(moduleRef.get(QueueService), 'inspectJob').mockImplementation(inspectJob);
    // The realtime layer listens to this event to tell the owner; capture it.
    app.get(EventEmitter2).on('job.ended', onJobEnded);
  });

  afterEach(async () => {
    deletePrefix.mockClear();
    inspectJob.mockReset();
    inspectJob.mockImplementation(async () => missing);
    events.length = 0;
    const users = await prisma.user.findMany({
      where: { email: { endsWith: DOMAIN } },
      select: { id: true },
    });
    await prisma.processingJob.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  });

  afterAll(async () => {
    app.get(EventEmitter2).off('job.ended', onJobEnded);
    await app?.close();
  });

  const makeUser = (): Promise<{ id: string }> =>
    prisma.user.create({
      data: { email: `sweep${Date.now()}-${++seq}${DOMAIN}`, firstName: 'S', lastName: 'W' },
      select: { id: true },
    });

  /** A garment job plus the garment it is processing, so the failure handler has an entity to mark. */
  async function seedJob(
    userId: string,
    opts: {
      status: 'QUEUED' | 'PROCESSING' | 'COMPLETED';
      queuedMinAgo: number;
      startedMinAgo?: number | null;
    },
  ): Promise<{ jobId: string; garmentId: string }> {
    const garment = await prisma.garment.create({
      data: { userId, status: 'PROCESSING', originalImageKey: 'users/x/original.jpg' },
    });
    const job = await prisma.processingJob.create({
      data: {
        type: 'garment:process',
        status: opts.status,
        contractVersion: '1.2.0',
        payload: {},
        userId,
        entityId: garment.id,
        entityType: 'garment',
        queuedAt: new Date(Date.now() - opts.queuedMinAgo * MIN),
        startedAt:
          opts.startedMinAgo === undefined || opts.startedMinAgo === null
            ? null
            : new Date(Date.now() - opts.startedMinAgo * MIN),
      },
    });
    return { jobId: job.id, garmentId: garment.id };
  }

  const statusOf = async (jobId: string): Promise<string> =>
    (await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } })).status;

  it('picks the right rows at the 15 / 60 minute boundaries and ignores finished jobs', async () => {
    const user = await makeUser();
    const queuedFresh = await seedJob(user.id, { status: 'QUEUED', queuedMinAgo: 59 });
    const queuedOld = await seedJob(user.id, { status: 'QUEUED', queuedMinAgo: 61 });
    const runningFresh = await seedJob(user.id, {
      status: 'PROCESSING',
      queuedMinAgo: 30,
      startedMinAgo: 14,
    });
    const runningOld = await seedJob(user.id, {
      status: 'PROCESSING',
      queuedMinAgo: 30,
      startedMinAgo: 16,
    });
    const neverStarted = await seedJob(user.id, { status: 'PROCESSING', queuedMinAgo: 120 });
    const done = await seedJob(user.id, { status: 'COMPLETED', queuedMinAgo: 500 });

    const result = await handler.sweepStaleJobs(new Date(), { userIds: [user.id] });

    expect(result).toEqual({ timedOut: 3, recovered: 0, failed: 0 });
    expect(await statusOf(queuedOld.jobId)).toBe('FAILED');
    expect(await statusOf(runningOld.jobId)).toBe('FAILED');
    expect(await statusOf(neverStarted.jobId)).toBe('FAILED');
    expect(await statusOf(queuedFresh.jobId)).toBe('QUEUED');
    expect(await statusOf(runningFresh.jobId)).toBe('PROCESSING');
    expect(await statusOf(done.jobId)).toBe('COMPLETED');
  });

  it('fails a lost job like a worker failure would: TIMED_OUT, garment FAILED, owner told', async () => {
    const user = await makeUser();
    const { jobId, garmentId } = await seedJob(user.id, { status: 'QUEUED', queuedMinAgo: 90 });

    await handler.sweepStaleJobs(new Date(), { userIds: [user.id] });

    const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe('FAILED');
    expect(job.errorCode).toBe('TIMED_OUT');
    expect((await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } })).status).toBe(
      'FAILED',
    );
    expect(events).toContainEqual({ jobId, userId: user.id });
  });

  it('leaves a job alone while BullMQ still has it (a backlog while the worker is down is not loss)', async () => {
    const user = await makeUser();
    const { jobId, garmentId } = await seedJob(user.id, { status: 'QUEUED', queuedMinAgo: 600 });
    inspectJob.mockImplementation(async () => ({ state: 'in-flight' }) as QueueJobSnapshot);

    await expect(handler.sweepStaleJobs(new Date(), { userIds: [user.id] })).resolves.toEqual({
      timedOut: 0,
      recovered: 0,
      failed: 0,
    });
    expect(await statusOf(jobId)).toBe('QUEUED');
    expect((await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } })).status).toBe(
      'PROCESSING',
    );
    expect(events).toEqual([]);
  });

  it('applies the real result of a job BullMQ finished whose completion event the API missed, and never calls it lost', async () => {
    const user = await makeUser();
    // Both live events were missed (the API was restarting): the row never left QUEUED.
    const { jobId, garmentId } = await seedJob(user.id, { status: 'QUEUED', queuedMinAgo: 90 });
    const folder = `users/${user.id}/garments/${garmentId}/`;
    const now = Date.now();
    inspectJob.mockImplementation(
      async () =>
        ({
          state: 'completed',
          returnvalue: {
            contractVersion: '1.2.0',
            jobId,
            type: 'garment:process',
            status: 'COMPLETED',
            entityId: garmentId,
            result: {
              processedImageKey: `${folder}processed.png`,
              thumbnailKey: `${folder}thumb.webp`,
              classification: {
                category: 'TOP',
                style: null,
                primaryColor: '#334455',
                secondaryColor: null,
                colorPalette: ['#334455'],
                fabric: null,
                tags: [],
                confidence: 0.9,
              },
              detectedMeasurements: null,
            },
            error: null,
            startedAt: new Date(now - 80 * MIN).toISOString(),
            finishedAt: new Date(now - 79 * MIN).toISOString(),
            workerVersion: 'serendeva-ai@test',
          },
        }) as QueueJobSnapshot,
    );

    await expect(handler.sweepStaleJobs(new Date(), { userIds: [user.id] })).resolves.toEqual({
      timedOut: 0,
      recovered: 1,
      failed: 0,
    });
    const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe('COMPLETED');
    expect(job.errorCode).toBeNull();
    expect((await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } })).status).toBe(
      'READY',
    );
  });

  it("keeps the worker's own failure reason when BullMQ recorded a failure whose event was missed", async () => {
    const user = await makeUser();
    const { jobId, garmentId } = await seedJob(user.id, {
      status: 'PROCESSING',
      queuedMinAgo: 40,
      startedMinAgo: 30,
    });
    inspectJob.mockImplementation(
      async () =>
        ({
          state: 'failed',
          failedReason: 'Out of memory',
          name: 'garment:process',
          processedOn: Date.now() - 30 * MIN,
        }) as QueueJobSnapshot,
    );

    await expect(handler.sweepStaleJobs(new Date(), { userIds: [user.id] })).resolves.toEqual({
      timedOut: 0,
      recovered: 1,
      failed: 0,
    });
    const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.errorCode).toBe('WORKER_FAILED');
    expect(job.errorMessage).toBe('Out of memory');
    expect((await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } })).status).toBe(
      'FAILED',
    );
  });

  it('cleans up garments stuck UPLOADING for over a day, and only those', async () => {
    const user = await makeUser();
    const age = (hours: number): Date => new Date(Date.now() - hours * HOUR);
    const stuck = await prisma.garment.create({
      data: { userId: user.id, status: 'UPLOADING', originalImageKey: '', createdAt: age(25) },
    });
    const recent = await prisma.garment.create({
      data: { userId: user.id, status: 'UPLOADING', originalImageKey: '', createdAt: age(23) },
    });
    const movedOn = await prisma.garment.create({
      data: {
        userId: user.id,
        status: 'PROCESSING',
        originalImageKey: 'users/x/o.jpg',
        createdAt: age(30),
      },
    });

    await expect(handler.sweepStuckUploads(new Date(), { userIds: [user.id] })).resolves.toEqual({
      failedUploads: 1,
      failed: 0,
    });

    expect(deletePrefix).toHaveBeenCalledWith(`users/${user.id}/garments/${stuck.id}/`);
    expect(deletePrefix).toHaveBeenCalledTimes(1);
    const after = await prisma.garment.findUniqueOrThrow({ where: { id: stuck.id } });
    expect(after.status).toBe('FAILED');
    expect(after.errorMessage).toMatch(/did not finish/);
    expect((await prisma.garment.findUniqueOrThrow({ where: { id: recent.id } })).status).toBe(
      'UPLOADING',
    );
    expect((await prisma.garment.findUniqueOrThrow({ where: { id: movedOn.id } })).status).toBe(
      'PROCESSING',
    );
  });

  it('never deletes the files of a garment that moved on, even when asked about it directly', async () => {
    const user = await makeUser();
    const moved = await prisma.garment.create({
      data: { userId: user.id, status: 'PROCESSING', originalImageKey: 'users/x/o.jpg' },
    });
    await handler.failStuckUpload({ id: moved.id, userId: user.id });
    expect(deletePrefix).not.toHaveBeenCalled();
    expect((await prisma.garment.findUniqueOrThrow({ where: { id: moved.id } })).status).toBe(
      'PROCESSING',
    );
  });
});
