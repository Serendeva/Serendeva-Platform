import { describe, expect, it, vi } from 'vitest';
import { AssetsSweepOrphansHandler } from '../handlers/assets-sweep-orphans.handler';
import {
  BODY_PHOTO_MAX_AGE_MS,
  STALE_PROCESSING_MS,
  STALE_QUEUED_MS,
  STUCK_UPLOAD_MAX_AGE_MS,
  SWEEP_BATCH_SIZE,
} from '../platform.constants';

const NOW = new Date('2026-12-01T02:30:00.000Z');
const ago = (ms: number): Date => new Date(NOW.getTime() - ms);

interface Opts {
  jobBatches?: Array<Array<{ id: string; type: string; contractVersion: string }>>;
  garmentBatches?: Array<Array<{ id: string; userId: string }>>;
  handleFails?: string;
  r2Fails?: string;
  bodyPhotosDeleted?: number;
  bodyPhotosFail?: boolean;
}

function setup(opts: Opts = {}) {
  const calls: string[] = [];
  const jobBatches = [...(opts.jobBatches ?? [])];
  const garmentBatches = [...(opts.garmentBatches ?? [])];
  const prisma = {
    processingJob: {
      findMany: vi.fn(async (_args?: unknown) => jobBatches.shift() ?? []),
    },
    garment: {
      findMany: vi.fn(async (_args?: unknown) => garmentBatches.shift() ?? []),
      updateMany: vi.fn(async (_args?: unknown) => {
        calls.push('garment:fail');
        return { count: 1 };
      }),
    },
  };
  const jobResults = {
    handle: vi.fn(async (envelope: { jobId: string }) => {
      calls.push(`job:${envelope.jobId}`);
      if (opts.handleFails === envelope.jobId) throw new Error('db down');
    }),
  };
  const queue = {
    removeJob: vi.fn(async (_queue: string, _id: string) => {
      calls.push('queue:remove');
    }),
  };
  const storage = {
    deletePrefix: vi.fn(async (prefix: string) => {
      calls.push(`r2:${prefix}`);
      if (opts.r2Fails && prefix.includes(opts.r2Fails)) throw new Error('r2 down');
    }),
    deleteOlderThan: vi.fn(async (_prefix: string, _cutoff: Date) => {
      if (opts.bodyPhotosFail) throw new Error('r2 down');
      return opts.bodyPhotosDeleted ?? 0;
    }),
  };
  const handler = new AssetsSweepOrphansHandler(
    prisma as never,
    storage as never,
    jobResults as never,
    queue as never,
  );
  return { handler, prisma, jobResults, queue, storage, calls };
}

const job = (id: string, type = 'garment:process') => ({ id, type, contractVersion: '1.2.0' });

describe('AssetsSweepOrphansHandler.sweepStaleJobs', () => {
  it('looks only at jobs presumed lost: running too long, never seen starting, or queued far too long', async () => {
    const { handler, prisma } = setup();
    await handler.sweepStaleJobs(NOW);
    expect(prisma.processingJob.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { status: 'PROCESSING', startedAt: { lt: ago(STALE_PROCESSING_MS) } },
          { status: 'PROCESSING', startedAt: null, queuedAt: { lt: ago(STALE_QUEUED_MS) } },
          { status: 'QUEUED', queuedAt: { lt: ago(STALE_QUEUED_MS) } },
        ],
      },
      select: { id: true, type: true, contractVersion: true },
      orderBy: { queuedAt: 'asc' },
      take: SWEEP_BATCH_SIZE,
    });
  });

  it('fails each lost job through the normal result path, so its entity (garment, avatar) is marked and the owner is told', async () => {
    const { handler, jobResults } = setup({
      jobBatches: [[job('j1'), job('j2', 'avatar:generate')], []],
    });
    await expect(handler.sweepStaleJobs(NOW)).resolves.toEqual({ timedOut: 2, failed: 0 });
    expect(jobResults.handle).toHaveBeenCalledWith({
      contractVersion: '1.2.0',
      jobId: 'j2',
      type: 'avatar:generate',
      status: 'FAILED',
      entityId: null,
      result: null,
      error: {
        code: 'TIMED_OUT',
        message: 'No result received before the job timed out.',
        retryable: false,
      },
      startedAt: NOW.toISOString(),
      finishedAt: NOW.toISOString(),
      workerVersion: 'platform-sweeper',
    });
  });

  it('drops the job from its queue so the worker does not do work nobody is waiting for', async () => {
    const { handler, queue } = setup({
      jobBatches: [[job('j1', 'garment:process'), job('j2', 'avatar:render-try-on')], []],
    });
    await handler.sweepStaleJobs(NOW);
    expect(queue.removeJob).toHaveBeenCalledWith('garment', 'j1');
    expect(queue.removeJob).toHaveBeenCalledWith('avatar', 'j2');
  });

  it('keeps going past a job that cannot be failed, and never retries it within the run', async () => {
    const { handler, jobResults } = setup({
      jobBatches: [[job('bad'), job('ok')], [job('bad')], []],
      handleFails: 'bad',
    });
    await expect(handler.sweepStaleJobs(NOW)).resolves.toEqual({ timedOut: 1, failed: 1 });
    expect(jobResults.handle.mock.calls.filter((c) => c[0].jobId === 'bad')).toHaveLength(1);
  });

  it('does not spin on a job that stays unfinished after being handled (no result handler registered)', async () => {
    const { handler, prisma } = setup({
      jobBatches: [[job('stuck')], [job('stuck')], [job('stuck')]],
    });
    await handler.sweepStaleJobs(NOW);
    expect(prisma.processingJob.findMany.mock.calls.length).toBeLessThanOrEqual(2);
  });
});

describe('AssetsSweepOrphansHandler.sweepStuckUploads', () => {
  it('looks only at garments still UPLOADING after 24 hours', async () => {
    const { handler, prisma } = setup();
    await handler.sweepStuckUploads(NOW);
    expect(prisma.garment.findMany).toHaveBeenCalledWith({
      where: { status: 'UPLOADING', createdAt: { lt: ago(STUCK_UPLOAD_MAX_AGE_MS) } },
      select: { id: true, userId: true },
      orderBy: { createdAt: 'asc' },
      take: SWEEP_BATCH_SIZE,
    });
  });

  it('deletes any partial upload from R2 first, then marks the row FAILED, only while it is still UPLOADING', async () => {
    const { handler, prisma, calls } = setup({
      garmentBatches: [[{ id: 'g1', userId: 'u1' }], []],
    });
    await expect(handler.sweepStuckUploads(NOW)).resolves.toEqual({ failedUploads: 1, failed: 0 });
    expect(calls).toEqual(['r2:users/u1/garments/g1/', 'garment:fail']);
    expect(prisma.garment.updateMany).toHaveBeenCalledWith({
      where: { id: 'g1', status: 'UPLOADING' },
      data: { status: 'FAILED', errorMessage: 'Garment upload did not finish. Please try again.' },
    });
  });

  it('leaves the row UPLOADING when R2 cannot be cleaned, so the next night tries again', async () => {
    const { handler, prisma } = setup({
      garmentBatches: [[{ id: 'g1', userId: 'u1' }], []],
      r2Fails: 'g1',
    });
    await expect(handler.sweepStuckUploads(NOW)).resolves.toEqual({ failedUploads: 0, failed: 1 });
    expect(prisma.garment.updateMany).not.toHaveBeenCalled();
  });

  it('refuses an id that is not a plain id rather than build an R2 path from it', async () => {
    const { handler, storage } = setup({ garmentBatches: [[{ id: 'g1', userId: '../u1' }], []] });
    await expect(handler.sweepStuckUploads(NOW)).resolves.toEqual({ failedUploads: 0, failed: 1 });
    expect(storage.deletePrefix).not.toHaveBeenCalled();
  });
});

describe('AssetsSweepOrphansHandler.sweepBodyPhotos', () => {
  it('deletes transient body photos older than 24 hours (defence in depth behind the worker and the R2 lifecycle rule)', async () => {
    const { handler, storage } = setup({ bodyPhotosDeleted: 4 });
    await expect(handler.sweepBodyPhotos(NOW)).resolves.toEqual({
      bodyPhotosDeleted: 4,
      failed: 0,
    });
    expect(storage.deleteOlderThan).toHaveBeenCalledWith(
      'tmp/body-photos/',
      ago(BODY_PHOTO_MAX_AGE_MS),
    );
  });

  it('reports a failure instead of throwing', async () => {
    const { handler } = setup({ bodyPhotosFail: true });
    await expect(handler.sweepBodyPhotos(NOW)).resolves.toEqual({
      bodyPhotosDeleted: 0,
      failed: 1,
    });
  });
});

describe('AssetsSweepOrphansHandler.handle', () => {
  it('runs every sweep and reports counts only', async () => {
    const { handler } = setup({
      jobBatches: [[job('j1')], []],
      garmentBatches: [[{ id: 'g1', userId: 'u1' }], []],
      bodyPhotosDeleted: 3,
    });
    await expect(handler.handle({} as never)).resolves.toEqual({
      timedOut: 1,
      failedUploads: 1,
      bodyPhotosDeleted: 3,
      failed: 0,
    });
  });

  it('one sweep failing does not stop the others, and the job fails at the end so the alert fires', async () => {
    const { handler, storage } = setup({
      jobBatches: [[job('bad')], []],
      handleFails: 'bad',
      bodyPhotosDeleted: 2,
    });
    await expect(handler.handle({} as never)).rejects.toThrow(/1 failure/);
    expect(storage.deleteOlderThan).toHaveBeenCalled();
  });
});
