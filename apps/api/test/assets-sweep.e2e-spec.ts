import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { S3Client } from '@aws-sdk/client-s3';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { QueueService } from '../src/infrastructure/queue/queue.service';
import { S3_CLIENT, StorageService } from '../src/infrastructure/storage/storage.service';
import { AssetsSweepOrphansHandler } from '../src/modules/platform/handlers/assets-sweep-orphans.handler';

const DOMAIN = '@e2e-sweep.test';
const MIN = 60_000;
const HOUR = 60 * MIN;

// Requires local Postgres + Redis (docker compose up -d postgres redis). R2 is stubbed.
describe('assets:sweep-orphans (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let handler: AssetsSweepOrphansHandler;
  let deletePrefix: ReturnType<typeof vi.fn>;
  let removeJob: ReturnType<typeof vi.fn>;
  let seq = 0;
  const events: Array<{ jobId: string; userId: string }> = [];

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
    removeJob = vi.fn(async () => undefined);
    vi.spyOn(moduleRef.get(QueueService), 'removeJob').mockImplementation(removeJob);
    // The realtime layer listens to this event to tell the owner; capture it.
    app.get(EventEmitter2).on('job.ended', (e: { jobId: string; userId: string }) => {
      events.push(e);
    });
  });

  afterEach(async () => {
    deletePrefix.mockClear();
    removeJob.mockClear();
    events.length = 0;
    const users = await prisma.user.findMany({
      where: { email: { endsWith: DOMAIN } },
      select: { id: true },
    });
    await prisma.processingJob.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  });

  afterAll(async () => {
    await app?.close();
  });

  const makeUser = (): Promise<{ id: string }> =>
    prisma.user.create({
      data: { email: `sweep${Date.now()}-${++seq}${DOMAIN}`, firstName: 'S', lastName: 'W' },
      select: { id: true },
    });

  it('fails a lost garment job like a worker failure would: job TIMED_OUT, garment FAILED, owner told, queue entry dropped', async () => {
    const user = await makeUser();
    const garment = await prisma.garment.create({
      data: { userId: user.id, status: 'PROCESSING', originalImageKey: 'users/x/original.jpg' },
    });
    const job = await prisma.processingJob.create({
      data: {
        type: 'garment:process',
        status: 'PROCESSING',
        contractVersion: '1.2.0',
        payload: {},
        userId: user.id,
        entityId: garment.id,
        entityType: 'garment',
        queuedAt: new Date(Date.now() - 2 * HOUR),
        startedAt: new Date(Date.now() - 30 * MIN),
      },
    });

    await handler.timeOutJob(
      { id: job.id, type: job.type, contractVersion: job.contractVersion },
      new Date(),
    );

    const failedJob = await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(failedJob.status).toBe('FAILED');
    expect(failedJob.errorCode).toBe('TIMED_OUT');
    expect((await prisma.garment.findUniqueOrThrow({ where: { id: garment.id } })).status).toBe(
      'FAILED',
    );
    expect(events).toContainEqual({ jobId: job.id, userId: user.id });
    expect(removeJob).toHaveBeenCalledWith('garment', job.id);
  });

  it('does not touch a job that finished while the sweep was deciding', async () => {
    const user = await makeUser();
    const job = await prisma.processingJob.create({
      data: {
        type: 'garment:process',
        status: 'COMPLETED',
        contractVersion: '1.2.0',
        payload: {},
        userId: user.id,
        completedAt: new Date(),
      },
    });
    await handler.timeOutJob(
      { id: job.id, type: job.type, contractVersion: job.contractVersion },
      new Date(),
    );
    expect((await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe(
      'COMPLETED',
    );
    expect(events).toEqual([]);
  });

  it('cleans up a garment stuck UPLOADING: partial upload deleted, row FAILED; a garment that moved on is left alone', async () => {
    const user = await makeUser();
    const stuck = await prisma.garment.create({
      data: { userId: user.id, status: 'UPLOADING', originalImageKey: '' },
    });
    const moved = await prisma.garment.create({
      data: { userId: user.id, status: 'PROCESSING', originalImageKey: 'users/x/o.jpg' },
    });

    await handler.failStuckUpload({ id: stuck.id, userId: user.id });
    await handler.failStuckUpload({ id: moved.id, userId: user.id });

    expect(deletePrefix).toHaveBeenCalledWith(`users/${user.id}/garments/${stuck.id}/`);
    const after = await prisma.garment.findUniqueOrThrow({ where: { id: stuck.id } });
    expect(after.status).toBe('FAILED');
    expect(after.errorMessage).toMatch(/did not finish/);
    expect((await prisma.garment.findUniqueOrThrow({ where: { id: moved.id } })).status).toBe(
      'PROCESSING',
    );
  });
});
