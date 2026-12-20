import { UnrecoverableError } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { AssetsSweepOrphansHandler } from '../handlers/assets-sweep-orphans.handler';
import {
  BODY_PHOTO_MAX_AGE_MS,
  STAGED_RESULT_MAX_AGE_MS,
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
  /** What BullMQ says about each job; default: the job is gone from the queue. */
  snapshot?: (id: string) => Record<string, unknown>;
  /** What JobResultService reports for a synthetic timeout; default: applied. */
  handleOutcome?: (id: string) => string;
  handleFails?: string;
  r2Fails?: string;
  stillUploading?: boolean;
  bodyPhotosDeleted?: number;
  bodyPhotosFail?: boolean;
  orphanObjectsDeleted?: number;
  orphanSweepFails?: boolean;
  /** The worker has its own bucket (docs/decisions/worker-bucket.md); default: one shared bucket. */
  separateWorkerBucket?: boolean;
  stagedDeleted?: number;
  legacyBodyPhotosDeleted?: number;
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
      findFirst: vi.fn(async (_args?: unknown) =>
        (opts.stillUploading ?? true) ? { id: 'x' } : null,
      ),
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
      return opts.handleOutcome?.(envelope.jobId) ?? 'applied';
    }),
    applyWorkerReturn: vi.fn(async (_id: string, _value: unknown) => 'applied'),
    applyWorkerFailure: vi.fn(async (..._args: unknown[]) => 'applied'),
  };
  const queue = {
    inspectJob: vi.fn(async (_queue: string, id: string) =>
      opts.snapshot ? opts.snapshot(id) : { state: 'missing' },
    ),
  };
  const storage = {
    bucketName: 'assets',
    deletePrefix: vi.fn(async (prefix: string) => {
      calls.push(`r2:${prefix}`);
      if (opts.r2Fails && prefix.includes(opts.r2Fails)) throw new Error('r2 down');
    }),
    // Only photos staged before the split can still be here.
    deleteOlderThan: vi.fn(
      async (_prefix: string, _cutoff: Date) => opts.legacyBodyPhotosDeleted ?? 0,
    ),
  };
  const workerStorage = {
    bucketName: opts.separateWorkerBucket ? 'worker' : 'assets',
    deleteOlderThan: vi.fn(async (prefix: string, _cutoff: Date) => {
      if (opts.bodyPhotosFail) throw new Error('r2 down');
      return prefix === 'tmp/body-photos/'
        ? (opts.bodyPhotosDeleted ?? 0)
        : (opts.stagedDeleted ?? 0);
    }),
  };
  const orphans = {
    sweep: vi.fn(async (_now: Date) => {
      calls.push('orphans:sweep');
      if (opts.orphanSweepFails) throw new Error('refused');
      return {
        scanned: 10,
        orphansDeleted: opts.orphanObjectsDeleted ?? 0,
        unrecognised: 0,
        capped: false,
      };
    }),
  };
  const handler = new AssetsSweepOrphansHandler(
    prisma as never,
    storage as never,
    workerStorage as never,
    jobResults as never,
    queue as never,
    orphans as never,
  );
  return { handler, prisma, jobResults, queue, storage, workerStorage, orphans, calls };
}

const job = (id: string, type = 'garment:process') => ({ id, type, contractVersion: '1.2.0' });
const STALE_WHERE = {
  OR: [
    { status: 'PROCESSING', startedAt: { lt: ago(STALE_PROCESSING_MS) } },
    { status: 'PROCESSING', startedAt: null, queuedAt: { lt: ago(STALE_QUEUED_MS) } },
    { status: 'QUEUED', queuedAt: { lt: ago(STALE_QUEUED_MS) } },
  ],
};

describe('AssetsSweepOrphansHandler.sweepStaleJobs', () => {
  it('picks out candidates: running a long time, never seen starting, or queued a long time', async () => {
    const { handler, prisma } = setup();
    await handler.sweepStaleJobs(NOW);
    expect(prisma.processingJob.findMany).toHaveBeenCalledWith({
      where: STALE_WHERE,
      select: { id: true, type: true, contractVersion: true },
      orderBy: { queuedAt: 'asc' },
      take: SWEEP_BATCH_SIZE,
    });
  });

  it('can be limited to some accounts (tests and one-off repairs)', async () => {
    const { handler, prisma } = setup();
    await handler.sweepStaleJobs(NOW, { userIds: ['u1'] });
    expect(prisma.processingJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ...STALE_WHERE, userId: { in: ['u1'] } } }),
    );
  });

  it('fails a job BullMQ no longer has, through the normal result path (entity marked, owner told)', async () => {
    const { handler, jobResults } = setup({
      jobBatches: [[job('j1'), job('j2', 'avatar:generate')], []],
    });
    await expect(handler.sweepStaleJobs(NOW)).resolves.toEqual({
      timedOut: 2,
      recovered: 0,
      failed: 0,
    });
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

  it.each(['waiting', 'delayed', 'active'])(
    'leaves a job alone while BullMQ still has it %s (a backlog or a long run is not a lost job)',
    async (state) => {
      const { handler, jobResults } = setup({
        jobBatches: [[job('j1')], []],
        snapshot: () => ({ state }),
      });
      await expect(handler.sweepStaleJobs(NOW)).resolves.toEqual({
        timedOut: 0,
        recovered: 0,
        failed: 0,
      });
      expect(jobResults.handle).not.toHaveBeenCalled();
    },
  );

  it('applies the real result of a job BullMQ finished but whose event was missed, instead of calling it lost', async () => {
    const result = { jobId: 'j1', status: 'COMPLETED' };
    const { handler, jobResults } = setup({
      jobBatches: [[job('j1')], []],
      snapshot: () => ({ state: 'completed', returnvalue: result }),
    });
    await expect(handler.sweepStaleJobs(NOW)).resolves.toEqual({
      timedOut: 0,
      recovered: 1,
      failed: 0,
    });
    expect(jobResults.applyWorkerReturn).toHaveBeenCalledWith('j1', result);
    expect(jobResults.handle).not.toHaveBeenCalled();
  });

  it("keeps the worker's real failure reason for a job BullMQ failed, not TIMED_OUT", async () => {
    const { handler, jobResults } = setup({
      jobBatches: [[job('j1')], []],
      snapshot: () => ({
        state: 'failed',
        failedReason: 'OOM',
        name: 'garment:process',
        processedOn: 5,
      }),
    });
    await expect(handler.sweepStaleJobs(NOW)).resolves.toMatchObject({ recovered: 1 });
    expect(jobResults.applyWorkerFailure).toHaveBeenCalledWith('j1', 'garment:process', 'OOM', 5);
    expect(jobResults.handle).not.toHaveBeenCalled();
  });

  it('counts a job whose type has no result handler as a failure (it stays open, the alert must fire), not as timed out', async () => {
    const { handler } = setup({
      jobBatches: [[job('j1', 'catalog:process')], []],
      handleOutcome: () => 'no-handler',
    });
    await expect(handler.sweepStaleJobs(NOW)).resolves.toEqual({
      timedOut: 0,
      recovered: 0,
      failed: 1,
    });
  });

  it('does not count a job that a real result finished meanwhile', async () => {
    const { handler } = setup({
      jobBatches: [[job('j1')], []],
      handleOutcome: () => 'already-terminal',
    });
    await expect(handler.sweepStaleJobs(NOW)).resolves.toEqual({
      timedOut: 0,
      recovered: 0,
      failed: 0,
    });
  });

  it('keeps going past a job that cannot be failed, and never retries it within the run', async () => {
    const { handler, jobResults } = setup({
      jobBatches: [[job('bad'), job('ok')], [job('bad')], []],
      handleFails: 'bad',
    });
    await expect(handler.sweepStaleJobs(NOW)).resolves.toEqual({
      timedOut: 1,
      recovered: 0,
      failed: 1,
    });
    expect(jobResults.handle.mock.calls.filter((c) => c[0].jobId === 'bad')).toHaveLength(1);
  });

  it('only excludes rows that stayed open from later queries (finished ones leave the result set by themselves)', async () => {
    const { handler, prisma } = setup({
      jobBatches: [[job('done'), job('waiting')], [], []],
      snapshot: (id) => (id === 'waiting' ? { state: 'waiting' } : { state: 'missing' }),
    });
    await handler.sweepStaleJobs(NOW);
    const second = prisma.processingJob.findMany.mock.calls[1]?.[0] as { where: { id?: unknown } };
    expect(second.where.id).toEqual({ notIn: ['waiting'] });
  });

  it('does not spin on a job that stays unfinished after being handled', async () => {
    const { handler, prisma } = setup({
      jobBatches: [[job('stuck')], [job('stuck')], [job('stuck')]],
      handleOutcome: () => 'no-handler',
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

  it('can be limited to some accounts (tests and one-off repairs)', async () => {
    const { handler, prisma } = setup();
    await handler.sweepStuckUploads(NOW, { userIds: ['u1'] });
    expect(prisma.garment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'UPLOADING',
          createdAt: { lt: ago(STUCK_UPLOAD_MAX_AGE_MS) },
          userId: { in: ['u1'] },
        },
      }),
    );
  });

  it('checks the row is still UPLOADING before it deletes anything from R2 (a garment that moved on keeps its files)', async () => {
    const { handler, storage, prisma } = setup({ stillUploading: false });
    await handler.failStuckUpload({ id: 'g1', userId: 'u1' });
    expect(prisma.garment.findFirst).toHaveBeenCalledWith({
      where: { id: 'g1', status: 'UPLOADING' },
      select: { id: true },
    });
    expect(storage.deletePrefix).not.toHaveBeenCalled();
    expect(prisma.garment.updateMany).not.toHaveBeenCalled();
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
    const { handler, workerStorage } = setup({ bodyPhotosDeleted: 4 });
    await expect(handler.sweepBodyPhotos(NOW)).resolves.toEqual({
      bodyPhotosDeleted: 4,
      failed: 0,
    });
    expect(workerStorage.deleteOlderThan).toHaveBeenCalledWith(
      'tmp/body-photos/',
      ago(BODY_PHOTO_MAX_AGE_MS),
    );
  });

  it('with its own worker bucket, also clears photos staged in the assets bucket before the split', async () => {
    const { handler, storage } = setup({
      separateWorkerBucket: true,
      bodyPhotosDeleted: 4,
      legacyBodyPhotosDeleted: 2,
    });

    await expect(handler.sweepBodyPhotos(NOW)).resolves.toEqual({
      bodyPhotosDeleted: 6,
      failed: 0,
    });
    expect(storage.deleteOlderThan).toHaveBeenCalledWith(
      'tmp/body-photos/',
      ago(BODY_PHOTO_MAX_AGE_MS),
    );
  });

  it('with one shared bucket, does not sweep the same folder twice', async () => {
    const { handler, storage } = setup({ bodyPhotosDeleted: 4, legacyBodyPhotosDeleted: 99 });

    await expect(handler.sweepBodyPhotos(NOW)).resolves.toEqual({
      bodyPhotosDeleted: 4,
      failed: 0,
    });
    expect(storage.deleteOlderThan).not.toHaveBeenCalled();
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
  describe('a stale-jobs-only run (the every-few-minutes schedule)', () => {
    it('reconciles jobs and touches nothing else: no R2 listing, no bucket delete, no row sweep', async () => {
      const { handler, prisma, storage, workerStorage, orphans, jobResults } = setup({
        jobBatches: [[job('j1')], []],
      });
      const result = await handler.handle({ data: { only: 'stale-jobs' } } as never);
      expect(jobResults.handle).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        timedOut: 1,
        recovered: 0,
        failedUploads: 0,
        bodyPhotosDeleted: 0,
        orphanObjectsDeleted: 0,
        failed: 0,
      });
      expect(prisma.garment.findMany).not.toHaveBeenCalled();
      expect(storage.deletePrefix).not.toHaveBeenCalled();
      expect(storage.deleteOlderThan).not.toHaveBeenCalled();
      expect(workerStorage.deleteOlderThan).not.toHaveBeenCalled();
      expect(orphans.sweep).not.toHaveBeenCalled();
    });

    it('still raises the alert when a job cannot be reconciled', async () => {
      const { handler } = setup({ jobBatches: [[job('j1')], []], handleFails: 'j1' });
      await expect(
        handler.handle({ data: { only: 'stale-jobs' } } as never),
      ).rejects.toBeInstanceOf(UnrecoverableError);
    });

    it('runs the full sweep for any other data, so a typo can never skip the R2 clean-up', async () => {
      const { handler, orphans } = setup({ jobBatches: [[]] });
      await handler.handle({ data: { only: 'stale-job' } } as never);
      expect(orphans.sweep).toHaveBeenCalledTimes(1);
      await handler.handle({} as never);
      expect(orphans.sweep).toHaveBeenCalledTimes(2);
    });
  });

  it('runs every sweep and reports counts only', async () => {
    const { handler } = setup({
      jobBatches: [[job('j1')], []],
      garmentBatches: [[{ id: 'g1', userId: 'u1' }], []],
      bodyPhotosDeleted: 3,
    });
    await expect(handler.handle({} as never)).resolves.toEqual({
      timedOut: 1,
      recovered: 0,
      failedUploads: 1,
      bodyPhotosDeleted: 3,
      orphanObjectsDeleted: 0,
      failed: 0,
    });
  });

  it('also removes R2 objects that no row owns, after the upload sweep has settled the rows', async () => {
    const { handler, orphans, calls } = setup({
      garmentBatches: [[{ id: 'g1', userId: 'u1' }], []],
      orphanObjectsDeleted: 7,
    });
    await expect(handler.handle({} as never)).resolves.toMatchObject({ orphanObjectsDeleted: 7 });
    expect(orphans.sweep).toHaveBeenCalledTimes(1);
    expect(calls.indexOf('garment:fail')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('garment:fail')).toBeLessThan(calls.indexOf('orphans:sweep'));
  });

  it('a refused or failed R2 orphan sweep does not stop the others, and fails the job so the alert fires', async () => {
    const { handler, workerStorage } = setup({ orphanSweepFails: true, bodyPhotosDeleted: 2 });
    await expect(handler.handle({} as never)).rejects.toThrow(/1 failure/);
    expect(workerStorage.deleteOlderThan).toHaveBeenCalled();
  });

  it('a failing earlier sweep does not stop the R2 orphan sweep either', async () => {
    const { handler, orphans } = setup({
      jobBatches: [[job('bad')], []],
      handleFails: 'bad',
    });
    await expect(handler.handle({} as never)).rejects.toThrow(/1 failure/);
    expect(orphans.sweep).toHaveBeenCalled();
  });

  it('fails without retries: a retry would run the whole sweep, deletes included, again', async () => {
    const { handler } = setup({ orphanSweepFails: true });
    await expect(handler.handle({} as never)).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it('one sweep failing does not stop the others, and the job fails at the end so the alert fires', async () => {
    const { handler, workerStorage } = setup({
      jobBatches: [[job('bad')], []],
      handleFails: 'bad',
      bodyPhotosDeleted: 2,
    });
    await expect(handler.handle({} as never)).rejects.toThrow(/1 failure/);
    expect(workerStorage.deleteOlderThan).toHaveBeenCalled();
  });
});

describe('AssetsSweepOrphansHandler.sweepStagedResults', () => {
  it('with its own worker bucket, deletes results the API never promoted after a day', async () => {
    const { handler, workerStorage } = setup({ separateWorkerBucket: true, stagedDeleted: 3 });

    await expect(handler.sweepStagedResults(NOW)).resolves.toEqual({ stagedDeleted: 6, failed: 0 });
    expect(workerStorage.deleteOlderThan).toHaveBeenCalledWith(
      'users/',
      ago(STAGED_RESULT_MAX_AGE_MS),
    );
    expect(workerStorage.deleteOlderThan).toHaveBeenCalledWith(
      'vendors/',
      ago(STAGED_RESULT_MAX_AGE_MS),
    );
  });

  it('with one shared bucket, deletes nothing: users/ there is the real data', async () => {
    const { handler, workerStorage, storage } = setup({ stagedDeleted: 3 });

    await expect(handler.sweepStagedResults(NOW)).resolves.toEqual({ stagedDeleted: 0, failed: 0 });
    expect(workerStorage.deleteOlderThan).not.toHaveBeenCalled();
    expect(storage.deleteOlderThan).not.toHaveBeenCalled();
  });

  it('reports a failure instead of throwing', async () => {
    const { handler } = setup({ separateWorkerBucket: true, bodyPhotosFail: true });

    await expect(handler.sweepStagedResults(NOW)).resolves.toEqual({ stagedDeleted: 0, failed: 1 });
  });
});
