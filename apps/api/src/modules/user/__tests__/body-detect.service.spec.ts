import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JobAlreadyActiveException } from '../../../common/exceptions/job-already-active.exception';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JOB_ENDED_EVENT } from '../../../infrastructure/queue/job-ended.event';
import type { QueueService } from '../../../infrastructure/queue/queue.service';
import type { WorkerStorageService } from '../../../infrastructure/storage/worker-storage.service';
import { BodyDetectService } from '../body-detect/body-detect.service';
import { ScanCancelledException } from '../exceptions/user.exceptions';

const USER = 'usr_1';
const JOB = 'job_1';
const FOLDER = `tmp/body-photos/${USER}/${JOB}/`;
const PHOTO = { originalname: 'p.jpg', buffer: Buffer.from('x') } as Express.Multer.File;
const PHOTOS = { frontPhoto: PHOTO, sidePhoto: PHOTO };

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

function makeDeps() {
  const calls: string[] = [];
  const track = <T>(name: string, value: T) =>
    vi.fn(async (..._args: unknown[]): Promise<T> => {
      calls.push(name);
      return value;
    });
  const prisma = {
    processingJob: {
      create: track('create', { id: JOB }),
      findFirst: track('findFirst', null as { id: string } | null),
      updateMany: track('updateMany', { count: 1 }),
      updateManyAndReturn: track('updateManyAndReturn', [] as { id: string }[]),
    },
    bodyMetrics: {
      findUnique: track('findHeight', null as { height: number | null; source: string } | null),
    },
  };
  const workerStorage = {
    uploadSanitized: vi.fn(async (_file: unknown, prefix: string) => {
      calls.push(`upload ${prefix.split('/').pop()}`);
      return `${prefix}.jpg`;
    }),
    deletePrefix: track('deletePrefix', 0),
  };
  const queue = { enqueue: track('enqueue', undefined), removeJob: track('removeJob', undefined) };
  const events = { emit: vi.fn((..._args: unknown[]) => true) };
  const service = new BodyDetectService(
    prisma as unknown as PrismaService,
    workerStorage as unknown as WorkerStorageService,
    queue as unknown as QueueService,
    events as never,
  );
  return { calls, prisma, workerStorage, queue, events, service };
}

describe('BodyDetectService.detect', () => {
  let deps: ReturnType<typeof makeDeps>;
  beforeEach(() => {
    deps = makeDeps();
  });

  const detect = (photos: Parameters<BodyDetectService['detect']>[1] = PHOTOS) =>
    deps.service.detect(USER, photos, { referenceObject: 'A4_PAPER' }, 'trace_1');

  it.each([
    ['no photos', {}],
    ['only a front photo', { frontPhoto: PHOTO }],
    ['only a side photo', { sidePhoto: PHOTO }],
  ])('400s on %s before anything is written', async (_label, photos) => {
    await expect(detect(photos)).rejects.toBeInstanceOf(BadRequestException);
    expect(deps.calls).toEqual([]);
  });

  it('reaps, claims the job, stores both photos, writes the payload, then enqueues - in that order', async () => {
    deps.prisma.bodyMetrics.findUnique.mockResolvedValueOnce({ height: 172, source: 'manual' });
    const response = await detect();

    expect(response).toEqual({ jobId: JOB, status: 'QUEUED', estimatedSeconds: 20 });
    expect(deps.calls).toEqual([
      'updateManyAndReturn',
      'create',
      'upload front',
      'upload side',
      'updateMany',
      'enqueue',
      'findFirst',
    ]);
    expect(deps.queue.enqueue).toHaveBeenCalledWith('body', 'body:measure', JOB, 'trace_1', USER, {
      frontPhotoKey: `${FOLDER}front.jpg`,
      sidePhotoKey: `${FOLDER}side.jpg`,
      referenceObject: 'A4_PAPER',
      declaredHeightCm: 172,
    });
  });

  it('creates the job row owned by the caller, before any photo exists', async () => {
    await detect();
    expect(deps.prisma.processingJob.create.mock.calls[0]?.[0]).toMatchObject({
      data: {
        type: 'body:measure',
        status: 'QUEUED',
        userId: USER,
        entityType: 'user',
        entityId: USER,
        traceId: 'trace_1',
      },
    });
  });

  it("never sends back a height that an earlier scan produced (the model's own estimate is not a declaration)", async () => {
    deps.prisma.bodyMetrics.findUnique.mockResolvedValueOnce({ height: 175.5, source: 'photo' });
    await detect();
    expect(deps.queue.enqueue.mock.calls[0]?.[5]).toMatchObject({ declaredHeightCm: null });
  });

  it('sends no declared height when the user has no height on file', async () => {
    await detect();
    expect(deps.queue.enqueue.mock.calls[0]?.[5]).toMatchObject({ declaredHeightCm: null });
  });

  it('409s JOB_ALREADY_ACTIVE when a scan is already in flight, uploading and queueing nothing', async () => {
    deps.prisma.processingJob.create.mockRejectedValueOnce(uniqueViolation());
    const err = await detect().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JobAlreadyActiveException);
    expect(deps.workerStorage.uploadSanitized).not.toHaveBeenCalled();
    expect(deps.queue.enqueue).not.toHaveBeenCalled();
    expect(deps.workerStorage.deletePrefix).not.toHaveBeenCalled();
  });

  it('rethrows any other claim error untouched', async () => {
    const boom = new Error('db down');
    deps.prisma.processingJob.create.mockRejectedValueOnce(boom);
    await expect(detect()).rejects.toBe(boom);
  });

  describe('when a step after the claim fails', () => {
    const expectUndone = (): void => {
      // the job is closed so it stops holding the user's slot...
      expect(deps.prisma.processingJob.updateMany.mock.calls.at(-1)?.[0]).toMatchObject({
        where: { id: JOB, status: { in: ['QUEUED', 'PROCESSING'] } },
        data: { status: 'FAILED', errorCode: 'ATTEMPT_ABORTED' },
      });
      // ...it is pulled from the queue in case the enqueue got through...
      expect(deps.queue.removeJob).toHaveBeenCalledWith('body', JOB);
      // ...and the photos go now, not at the nightly sweep
      expect(deps.workerStorage.deletePrefix).toHaveBeenCalledWith(FOLDER);
    };

    it('undoes everything and rethrows when the second photo is rejected', async () => {
      const bad = new BadRequestException('not an image');
      deps.workerStorage.uploadSanitized.mockImplementationOnce(async () => `${FOLDER}front.jpg`);
      deps.workerStorage.uploadSanitized.mockRejectedValueOnce(bad);
      await expect(detect()).rejects.toBe(bad);
      expectUndone();
      expect(deps.queue.enqueue).not.toHaveBeenCalled();
    });

    it('undoes everything and rethrows when the queue refuses the job', async () => {
      const down = new Error('redis down');
      deps.queue.enqueue.mockRejectedValueOnce(down);
      await expect(detect()).rejects.toBe(down);
      expectUndone();
    });

    it('still reports the original error, and runs every cleanup step, when cleanup itself fails', async () => {
      const original = new Error('redis down');
      deps.queue.enqueue.mockRejectedValueOnce(original);
      // 1st updateMany = the payload write (succeeds), 2nd = closing the job during cleanup (fails)
      deps.prisma.processingJob.updateMany.mockResolvedValueOnce({ count: 1 });
      deps.prisma.processingJob.updateMany.mockRejectedValueOnce(new Error('db down'));
      deps.queue.removeJob.mockRejectedValueOnce(new Error('redis down too'));
      await expect(detect()).rejects.toBe(original);
      expect(deps.workerStorage.deletePrefix).toHaveBeenCalledWith(FOLDER);
    });
  });

  describe('when the user cancels while the scan is being started', () => {
    it('during the upload: the payload is not written to the failed job, nothing is queued, the photos go', async () => {
      // the payload write is conditional on the job still being active; the cancel already failed it
      deps.prisma.processingJob.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(detect()).rejects.toBeInstanceOf(ScanCancelledException);
      expect(deps.queue.enqueue).not.toHaveBeenCalled();
      expect(deps.workerStorage.deletePrefix).toHaveBeenCalledWith(FOLDER);
      expect(deps.queue.removeJob).toHaveBeenCalledWith('body', JOB);
    });

    it('just after the enqueue: the job is taken back out of the queue and the photos go', async () => {
      deps.prisma.processingJob.findFirst.mockResolvedValueOnce({ id: JOB });
      await expect(detect()).rejects.toBeInstanceOf(ScanCancelledException);
      expect(deps.prisma.processingJob.findFirst.mock.calls[0]?.[0]).toMatchObject({
        where: { id: JOB, status: 'FAILED', errorCode: 'ATTEMPT_ABORTED' },
      });
      expect(deps.queue.removeJob).toHaveBeenCalledWith('body', JOB);
      expect(deps.workerStorage.deletePrefix).toHaveBeenCalledWith(FOLDER);
    });

    it('a worker that already answered (a finished scan, not a cancel) is not treated as cancelled', async () => {
      // findFirst only matches FAILED + ATTEMPT_ABORTED; a COMPLETED job does not
      deps.prisma.processingJob.findFirst.mockResolvedValueOnce(null);
      await expect(detect()).resolves.toMatchObject({ jobId: JOB });
      expect(deps.workerStorage.deletePrefix).not.toHaveBeenCalled();
    });
  });

  describe('lost jobs', () => {
    it("fails the caller's overdue scans, announces each once and drops them from the queue, before claiming", async () => {
      deps.prisma.processingJob.updateManyAndReturn.mockResolvedValueOnce([
        { id: 'old_1' },
        { id: 'old_2' },
      ]);
      await detect();

      const reap = deps.prisma.processingJob.updateManyAndReturn.mock.calls[0]?.[0] as {
        where: { userId: string; type: string; OR: unknown[] };
        data: { status: string; errorCode: string };
      };
      expect(reap.where).toMatchObject({ userId: USER, type: 'body:measure' });
      expect(reap.where.OR).toHaveLength(3);
      expect(reap.data).toMatchObject({ status: 'FAILED', errorCode: 'TIMED_OUT' });

      expect(deps.events.emit.mock.calls).toEqual([
        [JOB_ENDED_EVENT, { jobId: 'old_1', userId: USER }],
        [JOB_ENDED_EVENT, { jobId: 'old_2', userId: USER }],
      ]);
      expect(deps.queue.removeJob).toHaveBeenCalledWith('body', 'old_1');
      expect(deps.queue.removeJob).toHaveBeenCalledWith('body', 'old_2');
      expect(deps.calls.indexOf('updateManyAndReturn')).toBeLessThan(deps.calls.indexOf('create'));
    });

    it('announces nothing when no scan is overdue', async () => {
      await detect();
      expect(deps.events.emit).not.toHaveBeenCalled();
    });

    it('is not stopped by a listener that throws', async () => {
      deps.prisma.processingJob.updateManyAndReturn.mockResolvedValueOnce([{ id: 'old_1' }]);
      deps.events.emit.mockImplementationOnce(() => {
        throw new Error('listener bug');
      });
      await expect(detect()).resolves.toMatchObject({ jobId: JOB });
      expect(deps.queue.removeJob).toHaveBeenCalledWith('body', 'old_1');
    });
  });
});

describe('BodyDetectService.cancelActive', () => {
  it("fails only the caller's in-flight scans, drops them from the queue and announces them (which deletes the photos)", async () => {
    const deps = makeDeps();
    deps.prisma.processingJob.updateManyAndReturn.mockResolvedValueOnce([{ id: JOB }]);
    await deps.service.cancelActive(USER);

    expect(deps.prisma.processingJob.updateManyAndReturn.mock.calls[0]?.[0]).toMatchObject({
      where: { userId: USER, type: 'body:measure', status: { in: ['QUEUED', 'PROCESSING'] } },
      data: { status: 'FAILED', errorCode: 'ATTEMPT_ABORTED' },
    });
    expect(deps.queue.removeJob).toHaveBeenCalledWith('body', JOB);
    expect(deps.events.emit).toHaveBeenCalledWith(JOB_ENDED_EVENT, { jobId: JOB, userId: USER });
  });

  it('does nothing when no scan is running', async () => {
    const deps = makeDeps();
    await deps.service.cancelActive(USER);
    expect(deps.events.emit).not.toHaveBeenCalled();
    expect(deps.queue.removeJob).not.toHaveBeenCalled();
  });
});
