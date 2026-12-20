import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError, type Job } from 'bullmq';
import { CONTRACT_VERSION, JOB_TYPES, type JobType, type ResultEnvelope } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  JobResultService,
  type HandleOutcome,
} from '../../../infrastructure/queue/job-result.service';
import { QueueService } from '../../../infrastructure/queue/queue.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { WorkerStorageService } from '../../../infrastructure/storage/worker-storage.service';
import type { PlatformJobHandler } from '../platform-job-handler.interface';
import { R2OrphanSweeper, type SweepScope } from '../r2-orphan-sweeper.service';
import {
  BODY_PHOTO_MAX_AGE_MS,
  QUEUE_BY_JOB_TYPE,
  STALE_PROCESSING_MS,
  STAGED_RESULT_MAX_AGE_MS,
  STALE_QUEUED_MS,
  STUCK_UPLOAD_MAX_AGE_MS,
  SWEEP_BATCH_SIZE,
} from '../platform.constants';

export interface SweepOrphansResult {
  /** Jobs the queue no longer had, failed `TIMED_OUT`. */
  readonly timedOut: number;
  /** Jobs whose result BullMQ still held (the live event was missed), applied as the worker reported them. */
  readonly recovered: number;
  readonly failedUploads: number;
  readonly bodyPhotosDeleted: number;
  /** R2 objects under `users/` that no row owned, deleted. */
  readonly orphanObjectsDeleted: number;
  /** Items (or whole sweeps) that could not be cleaned up this run; any makes the job fail. */
  readonly failed: number;
}

type JobVerdict = 'timed-out' | 'recovered' | 'left-alone' | 'stuck';

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

/**
 * `assets:sweep-orphans` (nightly, DATA_LIFECYCLE.md §5): reconciles what a crash or a lost message
 * left half-done, because there is no transaction across Postgres, R2 and the queue. The first bullet
 * below, the stale-job reconcile, also runs alone every `JOBS_RECONCILE_EVERY_MINUTES` minutes (a job
 * carrying `{ only: 'stale-jobs' }`), so a result the API missed is applied soon, not at the next night.
 *
 * - Jobs the database still shows as open after a long time are checked against BullMQ itself, which
 *   knows whether work is still coming: waiting, delayed or running jobs are left alone (a backlog while
 *   the worker is down is not loss); a job BullMQ finished or failed whose live event was missed gets its
 *   real result applied; only a job BullMQ no longer has is failed `TIMED_OUT`, through the normal result
 *   path so the garment/avatar it belongs to is marked and the owner is told.
 * - Garments still `UPLOADING` after a day lost their request: any partial R2 upload goes first, then
 *   the row is marked `FAILED` (R2 before the row: a surviving row is visible, an orphaned object is not).
 * - Transient body photos older than a day are deleted, a third layer behind the worker and the R2
 *   lifecycle rule (DATA_LIFECYCLE.md §1).
 * - With a separate worker bucket (docs/decisions/worker-bucket.md), results the API never promoted
 *   (a failed job, a crash after the copy) are deleted from it after a day.
 *
 * - Last, R2 objects under `users/` that no row owns (`R2OrphanSweeper`): files a crash or a superseded
 *   render left behind, found by walking the bucket and checking each key against the rows.
 *
 * Each sweep runs even if another fails; failures are counted and fail the job at the end so the alert
 * fires. Everything here is safe to run again.
 */
@Injectable()
export class AssetsSweepOrphansHandler implements PlatformJobHandler {
  readonly jobType = JOB_TYPES.ASSETS_SWEEP_ORPHANS;
  private readonly logger = new Logger(AssetsSweepOrphansHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly workerStorage: WorkerStorageService,
    private readonly jobResults: JobResultService,
    private readonly queue: QueueService,
    private readonly orphans: R2OrphanSweeper,
  ) {}

  async handle(job: Job): Promise<SweepOrphansResult> {
    const now = new Date();
    const jobs = await this.guarded('stale jobs', () => this.sweepStaleJobs(now), {
      timedOut: 0,
      recovered: 0,
      failed: 1,
    });
    // The every-few-minutes schedule asks for the stale-job part alone. Exactly that value: any other data
    // (a typo included) runs the full sweep, so the R2 clean-up cannot be skipped by mistake.
    const jobsOnly = isStaleJobsOnly(job);
    const uploads = jobsOnly
      ? { failedUploads: 0, failed: 0 }
      : await this.guarded('stuck uploads', () => this.sweepStuckUploads(now), {
          failedUploads: 0,
          failed: 1,
        });
    const photos = jobsOnly
      ? { bodyPhotosDeleted: 0, failed: 0 }
      : await this.guarded('body photos', () => this.sweepBodyPhotos(now), {
          bodyPhotosDeleted: 0,
          failed: 1,
        });

    const staged = jobsOnly
      ? { stagedDeleted: 0, failed: 0 }
      : await this.guarded('staged results', () => this.sweepStagedResults(now), {
          stagedDeleted: 0,
          failed: 1,
        });

    // Last, so the rows the upload sweep just settled are what the bucket is compared against.
    const objects = jobsOnly
      ? { orphanObjectsDeleted: 0, failed: 0 }
      : await this.guarded('R2 objects', () => this.sweepOrphanObjects(now), {
          orphanObjectsDeleted: 0,
          failed: 1,
        });

    const result: SweepOrphansResult = {
      timedOut: jobs.timedOut,
      recovered: jobs.recovered,
      failedUploads: uploads.failedUploads,
      bodyPhotosDeleted: photos.bodyPhotosDeleted,
      orphanObjectsDeleted: objects.orphanObjectsDeleted + staged.stagedDeleted,
      failed: jobs.failed + uploads.failed + photos.failed + staged.failed + objects.failed,
    };
    this.logger.log(
      `assets:sweep-orphans timed out ${result.timedOut} jobs, recovered ${result.recovered}, ` +
        `failed ${result.failedUploads} uploads, deleted ${result.bodyPhotosDeleted} body photos and ` +
        `${result.orphanObjectsDeleted} unowned R2 objects, ${result.failed} failures`,
    );
    if (result.failed > 0) {
      // Not retried: a retry would run every sweep again (the R2 one deletes files), and the next night
      // repeats it anyway. UnrecoverableError still raises the alert line (platform-worker).
      throw new UnrecoverableError(
        `assets:sweep-orphans finished with ${result.failed} failure(s)`,
      );
    }
    return result;
  }

  async sweepStaleJobs(
    now: Date,
    scope: SweepScope = {},
  ): Promise<{ timedOut: number; recovered: number; failed: number }> {
    let timedOut = 0;
    let recovered = 0;
    let failed = 0;
    // Rows that stayed open this run. Rows that were resolved leave the result set by themselves, so
    // this stays small (it is not every row ever looked at).
    const open = new Set<string>();
    for (;;) {
      const rows = await this.prisma.processingJob.findMany({
        where: {
          OR: [
            { status: 'PROCESSING', startedAt: { lt: ago(now, STALE_PROCESSING_MS) } },
            { status: 'PROCESSING', startedAt: null, queuedAt: { lt: ago(now, STALE_QUEUED_MS) } },
            { status: 'QUEUED', queuedAt: { lt: ago(now, STALE_QUEUED_MS) } },
          ],
          ...(scope.userIds ? { userId: { in: [...scope.userIds] } } : {}),
          ...(open.size > 0 ? { id: { notIn: [...open] } } : {}),
        },
        select: { id: true, type: true, contractVersion: true },
        orderBy: { queuedAt: 'asc' },
        take: SWEEP_BATCH_SIZE,
      });
      const todo = rows.filter((row) => !open.has(row.id));
      if (todo.length === 0) break;
      for (const row of todo) {
        try {
          const verdict = await this.reconcileJob(row, now);
          if (verdict === 'timed-out') timedOut += 1;
          else if (verdict === 'recovered') recovered += 1;
          else {
            open.add(row.id);
            if (verdict === 'stuck') failed += 1;
          }
        } catch (err) {
          open.add(row.id);
          failed += 1;
          this.logger.error(`Could not reconcile job ${row.id}: ${String(err)}`);
        }
      }
    }
    return { timedOut, recovered, failed };
  }

  async sweepStuckUploads(
    now: Date,
    scope: SweepScope = {},
  ): Promise<{ failedUploads: number; failed: number }> {
    let failedUploads = 0;
    let failed = 0;
    const seen = new Set<string>();
    for (;;) {
      const rows = await this.prisma.garment.findMany({
        where: {
          status: 'UPLOADING',
          createdAt: { lt: ago(now, STUCK_UPLOAD_MAX_AGE_MS) },
          ...(scope.userIds ? { userId: { in: [...scope.userIds] } } : {}),
          ...(seen.size > 0 ? { id: { notIn: [...seen] } } : {}),
        },
        select: { id: true, userId: true },
        orderBy: { createdAt: 'asc' },
        take: SWEEP_BATCH_SIZE,
      });
      const todo = rows.filter((row) => !seen.has(row.id));
      if (todo.length === 0) break;
      for (const { id, userId } of todo) {
        seen.add(id);
        try {
          await this.failStuckUpload({ id, userId });
          failedUploads += 1;
        } catch (err) {
          failed += 1;
          this.logger.error(`Could not clean up stuck upload ${id}: ${String(err)}`);
        }
      }
    }
    return { failedUploads, failed };
  }

  /**
   * Decides what became of one job the database still shows as open, by asking BullMQ.
   * `stuck` = it stays open and needs a human (no result handler for its type, or a stored result that
   * is not a valid envelope), so the caller counts it as a failure and the alert fires.
   */
  async reconcileJob(
    row: { id: string; type: string; contractVersion: string },
    now: Date,
  ): Promise<JobVerdict> {
    const queueName = QUEUE_BY_JOB_TYPE[row.type as JobType];
    if (!queueName) throw new Error(`No queue is known for job type ${row.type}`);

    const snapshot = await this.queue.inspectJob(queueName, row.id);
    switch (snapshot.state) {
      case 'in-flight':
        return 'left-alone';
      case 'completed':
        return verdictOf(
          await this.jobResults.applyWorkerReturn(row.id, snapshot.returnvalue),
          'recovered',
        );
      case 'failed':
        return verdictOf(
          await this.jobResults.applyWorkerFailure(
            row.id,
            snapshot.name,
            snapshot.failedReason,
            snapshot.processedOn,
          ),
          'recovered',
        );
      case 'missing':
        return verdictOf(await this.jobResults.handle(timedOutEnvelope(row, now)), 'timed-out');
    }
  }

  /**
   * R2 first, then the row. Re-checks that the garment is still UPLOADING before deleting anything:
   * a garment that moved on in the meantime keeps its files.
   */
  async failStuckUpload({ id, userId }: { id: string; userId: string }): Promise<void> {
    if (!SAFE_ID.test(id) || !SAFE_ID.test(userId)) {
      throw new Error('Refusing to build an R2 path from an odd id');
    }
    const stillStuck = await this.prisma.garment.findFirst({
      where: { id, status: 'UPLOADING' },
      select: { id: true },
    });
    if (!stillStuck) return;
    await this.storage.deletePrefix(`users/${userId}/garments/${id}/`);
    await this.prisma.garment.updateMany({
      where: { id, status: 'UPLOADING' },
      data: { status: 'FAILED', errorMessage: 'Garment upload did not finish. Please try again.' },
    });
  }

  async sweepBodyPhotos(now: Date): Promise<{ bodyPhotosDeleted: number; failed: number }> {
    try {
      const cutoff = ago(now, BODY_PHOTO_MAX_AGE_MS);
      let bodyPhotosDeleted = await this.workerStorage.deleteOlderThan('tmp/body-photos/', cutoff);
      if (this.hasSeparateWorkerBucket()) {
        // Photos staged before the split may still sit in the assets bucket.
        bodyPhotosDeleted += await this.storage.deleteOlderThan('tmp/body-photos/', cutoff);
      }
      return { bodyPhotosDeleted, failed: 0 };
    } catch (err) {
      this.logger.error(`Could not sweep transient body photos: ${String(err)}`);
      return { bodyPhotosDeleted: 0, failed: 1 };
    }
  }

  /**
   * Deletes results the API never promoted from the worker's bucket. Only with a separate worker bucket:
   * in one-bucket mode `users/` is the real assets folder and nothing may be deleted by age.
   */
  async sweepStagedResults(now: Date): Promise<{ stagedDeleted: number; failed: number }> {
    if (!this.hasSeparateWorkerBucket()) return { stagedDeleted: 0, failed: 0 };
    try {
      const cutoff = ago(now, STAGED_RESULT_MAX_AGE_MS);
      const users = await this.workerStorage.deleteOlderThan('users/', cutoff);
      const vendors = await this.workerStorage.deleteOlderThan('vendors/', cutoff);
      return { stagedDeleted: users + vendors, failed: 0 };
    } catch (err) {
      this.logger.error(`Could not sweep staged results: ${String(err)}`);
      return { stagedDeleted: 0, failed: 1 };
    }
  }

  private hasSeparateWorkerBucket(): boolean {
    return this.workerStorage.bucketName !== this.storage.bucketName;
  }

  async sweepOrphanObjects(
    now: Date,
    scope: SweepScope = {},
  ): Promise<{ orphanObjectsDeleted: number; failed: number }> {
    const { orphansDeleted } = await this.orphans.sweep(now, scope);
    return { orphanObjectsDeleted: orphansDeleted, failed: 0 };
  }

  private async guarded<T>(label: string, run: () => Promise<T>, onError: T): Promise<T> {
    try {
      return await run();
    } catch (err) {
      this.logger.error(`assets:sweep-orphans ${label} sweep failed: ${String(err)}`);
      return onError;
    }
  }
}

const ago = (now: Date, ms: number): Date => new Date(now.getTime() - ms);

/** Maps what the result service did to what the sweep should report. */
function verdictOf(outcome: HandleOutcome | 'rejected', applied: JobVerdict): JobVerdict {
  if (outcome === 'applied') return applied;
  if (outcome === 'no-handler' || outcome === 'rejected') return 'stuck';
  return 'left-alone'; // unknown job, already finished, or a real result won the race
}

/** The "no result ever came" outcome, shaped as the worker's own failure envelope. */
function timedOutEnvelope(
  row: { id: string; type: string; contractVersion: string },
  now: Date,
): ResultEnvelope {
  return {
    contractVersion: row.contractVersion || CONTRACT_VERSION,
    jobId: row.id,
    type: row.type,
    status: 'FAILED',
    entityId: null,
    result: null,
    error: {
      code: 'TIMED_OUT',
      message: 'No result received before the job timed out.',
      retryable: false,
    },
    startedAt: now.toISOString(),
    finishedAt: now.toISOString(),
    workerVersion: 'platform-sweeper',
  };
}

/** True only for the scoped job the every-few-minutes schedule creates. */
function isStaleJobsOnly(job: Job): boolean {
  const data: unknown = job?.data;
  return (
    typeof data === 'object' && data !== null && (data as { only?: unknown }).only === 'stale-jobs'
  );
}
