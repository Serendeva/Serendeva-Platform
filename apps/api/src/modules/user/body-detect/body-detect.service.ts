import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@serendeva/database';
import {
  CONTRACT_VERSION,
  QUEUE_NAMES,
  type BodyMeasureData,
  type BodyMetricsDetectResponse,
  type DetectBodyMetricsInput,
} from '@serendeva/types';
import { JobAlreadyActiveException } from '../../../common/exceptions/job-already-active.exception';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JOB_ENDED_EVENT, type JobEndedEvent } from '../../../infrastructure/queue/job-ended.event';
import { QueueService } from '../../../infrastructure/queue/queue.service';
import { WorkerStorageService } from '../../../infrastructure/storage/worker-storage.service';
import { ScanCancelledException } from '../exceptions/user.exceptions';
import {
  BODY_DETECT_ESTIMATED_SECONDS,
  BODY_DETECT_STALE_PROCESSING_MS,
  BODY_DETECT_STALE_QUEUED_MS,
  BODY_MEASURE_JOB_TYPE,
  bodyPhotoFolder,
} from './body-detect.constants';

interface DetectPhotos {
  frontPhoto?: Express.Multer.File;
  sidePhoto?: Express.Multer.File;
}

const ACTIVE_STATUSES = ['QUEUED', 'PROCESSING'] as const;

/**
 * Starts a `body:measure` run: photos in, a queued job out (API_DESIGN.md `POST .../detect`).
 *
 * The order is the upload pipeline of DATA_LIFECYCLE.md §2, because body photos are the most
 * sensitive thing we handle: the job row first (it is the concurrency guard and gives every
 * photo an owner from birth), then the transient upload, then the queue. Every failure in
 * between undoes what was done so far; whatever a crash leaves behind is cleaned up later
 * (request-time reaper, nightly sweep, photo-folder listener).
 */
@Injectable()
export class BodyDetectService {
  private readonly logger = new Logger(BodyDetectService.name);

  constructor(
    private readonly prisma: PrismaService,
    // Body photos live in the worker's bucket (docs/decisions/worker-bucket.md).
    private readonly workerStorage: WorkerStorageService,
    private readonly queue: QueueService,
    private readonly events: EventEmitter2,
  ) {}

  async detect(
    userId: string,
    photos: DetectPhotos,
    input: DetectBodyMetricsInput,
    traceId: string,
  ): Promise<BodyMetricsDetectResponse> {
    const { frontPhoto, sidePhoto } = photos;
    // Checked before anything is written: the worker needs both views to calibrate the scale.
    if (!frontPhoto || !sidePhoto) {
      throw new BadRequestException('frontPhoto and sidePhoto are both required');
    }

    await this.failStaleJobs(userId);
    const jobId = await this.claimJob(userId, traceId);

    try {
      const frontPhotoKey = await this.workerStorage.uploadSanitized(
        frontPhoto,
        `${bodyPhotoFolder(userId, jobId)}front`,
      );
      const sidePhotoKey = await this.workerStorage.uploadSanitized(
        sidePhoto,
        `${bodyPhotoFolder(userId, jobId)}side`,
      );

      const payload: BodyMeasureData = {
        frontPhotoKey,
        sidePhotoKey,
        referenceObject: input.referenceObject,
        declaredHeightCm: await this.declaredHeight(userId),
      };
      // Conditional on the job still being active: if the user withdrew consent or deleted their metrics
      // while the photos were uploading, the job is already FAILED and must not be queued.
      const stored = await this.prisma.processingJob.updateMany({
        where: { id: jobId, status: { in: [...ACTIVE_STATUSES] } },
        data: { payload: payload as unknown as Prisma.InputJsonValue },
      });
      if (stored.count === 0) throw new ScanCancelledException();
      await this.queue.enqueue(
        QUEUE_NAMES.BODY,
        BODY_MEASURE_JOB_TYPE,
        jobId,
        traceId,
        userId,
        payload,
      );
      // A cancel can also land between the write above and the enqueue: its own cleanup then found
      // nothing in the queue. Look once more; if it happened, take the job back out (abandonAttempt
      // below) rather than let the worker process photos nobody consents to any more.
      if (await this.wasCancelled(jobId)) throw new ScanCancelledException();
    } catch (err) {
      await this.abandonAttempt(userId, jobId);
      throw err;
    }

    return { jobId, status: 'QUEUED', estimatedSeconds: BODY_DETECT_ESTIMATED_SECONDS };
  }

  /**
   * Ends the user's in-flight scans because the data they would produce is no longer wanted
   * (body metrics deleted, consent withdrawn). The job is failed first, and a failed job is final:
   * the worker's late result is ignored instead of re-creating what was just deleted. The
   * `job.ended` event then deletes the photos.
   */
  async cancelActive(userId: string): Promise<void> {
    const cancelled = await this.prisma.processingJob.updateManyAndReturn({
      where: { userId, type: BODY_MEASURE_JOB_TYPE, status: { in: [...ACTIVE_STATUSES] } },
      data: {
        status: 'FAILED',
        errorCode: 'ATTEMPT_ABORTED',
        errorMessage: 'Cancelled: the body data it would produce is no longer wanted.',
        completedAt: new Date(),
      },
      select: { id: true },
    });
    await this.retireJobs(userId, cancelled);
  }

  /**
   * A lost scan must not keep the user's one active slot (the partial unique index would answer every
   * new request with 409 until the nightly sweep). One conditional UPDATE both decides and reports:
   * the overdue test runs in the database at write time, so a job that started or finished meanwhile
   * is not touched, and the rows returned are exactly the ones THIS call failed, which makes the
   * announcement exactly-once even when two requests overlap.
   */
  private async failStaleJobs(userId: string): Promise<void> {
    const now = Date.now();
    const processingCutoff = new Date(now - BODY_DETECT_STALE_PROCESSING_MS);
    const queuedCutoff = new Date(now - BODY_DETECT_STALE_QUEUED_MS);
    const reaped = await this.prisma.processingJob.updateManyAndReturn({
      where: {
        userId,
        type: BODY_MEASURE_JOB_TYPE,
        OR: [
          { status: 'PROCESSING', startedAt: { lt: processingCutoff } },
          // never observed starting (event missed): fall back to a generous queue-age bound
          { status: 'PROCESSING', startedAt: null, queuedAt: { lt: queuedCutoff } },
          { status: 'QUEUED', queuedAt: { lt: queuedCutoff } },
        ],
      },
      data: {
        status: 'FAILED',
        errorCode: 'TIMED_OUT',
        errorMessage: 'No result received before the job timed out.',
        completedAt: new Date(),
      },
      select: { id: true },
    });
    await this.retireJobs(userId, reaped);
  }

  /** For jobs this call just failed: drop them from the queue and announce the end (which also deletes their photos). */
  private async retireJobs(userId: string, jobs: ReadonlyArray<{ id: string }>): Promise<void> {
    for (const { id } of jobs) this.announceJobEnded(id, userId);
    await Promise.allSettled(jobs.map(({ id }) => this.queue.removeJob(QUEUE_NAMES.BODY, id)));
  }

  /** Best effort: a throwing listener must not block the request that triggered the cleanup. */
  private announceJobEnded(jobId: string, userId: string): void {
    const event: JobEndedEvent = { jobId, userId };
    try {
      this.events.emit(JOB_ENDED_EVENT, event);
    } catch (err) {
      this.logger.error(`A "${JOB_ENDED_EVENT}" listener failed for job ${jobId}: ${String(err)}`);
    }
  }

  /** Only a cancel counts: a result that already came back (a very fast worker) is a finished scan, not a cancelled one. */
  private async wasCancelled(jobId: string): Promise<boolean> {
    const row = await this.prisma.processingJob.findFirst({
      where: { id: jobId, status: 'FAILED', errorCode: 'ATTEMPT_ABORTED' },
      select: { id: true },
    });
    return row !== null;
  }

  /** The partial unique index on active `body:measure` jobs makes "one scan in flight per user" atomic. */
  private async claimJob(userId: string, traceId: string): Promise<string> {
    try {
      const job = await this.prisma.processingJob.create({
        data: {
          type: BODY_MEASURE_JOB_TYPE,
          status: 'QUEUED',
          contractVersion: CONTRACT_VERSION,
          traceId,
          payload: {}, // filled in once the photos are stored (their keys carry this job's id)
          userId,
          entityType: 'user',
          entityId: userId,
        },
        select: { id: true },
      });
      return job.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new JobAlreadyActiveException();
      }
      throw err;
    }
  }

  /**
   * Improves the worker's scale calibration, so it must be a height the user gave us themselves. A height
   * that an earlier scan produced is the model's own estimate: sending it back as "declared" would make
   * every scan inherit (and compound) the last one's error.
   */
  private async declaredHeight(userId: string): Promise<number | null> {
    const row = await this.prisma.bodyMetrics.findUnique({
      where: { userId },
      select: { height: true, source: true },
    });
    return row?.source === 'manual' ? row.height : null;
  }

  /**
   * Undoes a failed attempt. Every step is best effort and independent: a cleanup failure must neither
   * mask the original error (the caller rethrows it) nor stop the remaining steps.
   * - The job is closed (it holds the user's one active slot) and pulled from the queue in case the
   *   enqueue reached Redis before it threw, so the worker never scans photos nobody is waiting for.
   * - Photos already uploaded are deleted now rather than at the nightly sweep.
   */
  private async abandonAttempt(userId: string, jobId: string): Promise<void> {
    const steps: [string, () => Promise<unknown>][] = [
      [
        'close job',
        () =>
          this.prisma.processingJob.updateMany({
            where: { id: jobId, status: { in: [...ACTIVE_STATUSES] } },
            data: {
              status: 'FAILED',
              errorCode: 'ATTEMPT_ABORTED',
              errorMessage: 'The scan could not be started.',
              completedAt: new Date(),
            },
          }),
      ],
      ['remove queued job', () => this.queue.removeJob(QUEUE_NAMES.BODY, jobId)],
      ['delete body photos', () => this.workerStorage.deletePrefix(bodyPhotoFolder(userId, jobId))],
    ];
    for (const [name, run] of steps) {
      try {
        await run();
      } catch (cleanupErr) {
        this.logger.error(`Body scan cleanup step "${name}" failed: ${String(cleanupErr)}`);
      }
    }
  }
}
