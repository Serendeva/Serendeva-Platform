import { Injectable, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { CONTRACT_VERSION, JOB_TYPES, type JobType, type ResultEnvelope } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JobResultService } from '../../../infrastructure/queue/job-result.service';
import { QueueService } from '../../../infrastructure/queue/queue.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import type { PlatformJobHandler } from '../platform-job-handler.interface';
import {
  BODY_PHOTO_MAX_AGE_MS,
  QUEUE_BY_JOB_TYPE,
  STALE_PROCESSING_MS,
  STALE_QUEUED_MS,
  STUCK_UPLOAD_MAX_AGE_MS,
  SWEEP_BATCH_SIZE,
} from '../platform.constants';

export interface SweepOrphansResult {
  readonly timedOut: number;
  readonly failedUploads: number;
  readonly bodyPhotosDeleted: number;
  /** Items (or whole sweeps) that could not be cleaned up this run; any makes the job fail. */
  readonly failed: number;
}

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

/**
 * `assets:sweep-orphans` (nightly, DATA_LIFECYCLE.md §5): reconciles what a crash or a lost message
 * left half-done, because there is no transaction across Postgres, R2 and the queue.
 *
 * - Jobs presumed lost (running far too long, or queued far too long) are failed `TIMED_OUT` through
 *   the normal result path, so the garment/avatar they belong to is marked and the owner is told, and
 *   are dropped from their queue.
 * - Garments still `UPLOADING` after a day lost their request: any partial R2 upload goes first, then
 *   the row is marked `FAILED` (R2 before the row: a surviving row is visible, an orphaned object is not).
 * - Transient body photos older than a day are deleted, a third layer behind the worker and the R2
 *   lifecycle rule (DATA_LIFECYCLE.md §1).
 *
 * Each sweep runs even if another fails; failures are counted and fail the job at the end so the alert
 * fires. Everything here is safe to run again. (Reconciling R2 objects that have no owning row at all
 * is a separate, listing-based pass: not built yet.)
 */
@Injectable()
export class AssetsSweepOrphansHandler implements PlatformJobHandler {
  readonly jobType = JOB_TYPES.ASSETS_SWEEP_ORPHANS;
  private readonly logger = new Logger(AssetsSweepOrphansHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly jobResults: JobResultService,
    private readonly queue: QueueService,
  ) {}

  async handle(_job: Job): Promise<SweepOrphansResult> {
    const now = new Date();
    const jobs = await this.guarded('stale jobs', () => this.sweepStaleJobs(now), {
      timedOut: 0,
      failed: 1,
    });
    const uploads = await this.guarded('stuck uploads', () => this.sweepStuckUploads(now), {
      failedUploads: 0,
      failed: 1,
    });
    const photos = await this.guarded('body photos', () => this.sweepBodyPhotos(now), {
      bodyPhotosDeleted: 0,
      failed: 1,
    });

    const result: SweepOrphansResult = {
      timedOut: jobs.timedOut,
      failedUploads: uploads.failedUploads,
      bodyPhotosDeleted: photos.bodyPhotosDeleted,
      failed: jobs.failed + uploads.failed + photos.failed,
    };
    this.logger.log(
      `assets:sweep-orphans timed out ${result.timedOut} jobs, failed ${result.failedUploads} uploads, ` +
        `deleted ${result.bodyPhotosDeleted} body photos, ${result.failed} failures`,
    );
    if (result.failed > 0) {
      throw new Error(`assets:sweep-orphans finished with ${result.failed} failure(s)`);
    }
    return result;
  }

  async sweepStaleJobs(now: Date): Promise<{ timedOut: number; failed: number }> {
    let timedOut = 0;
    let failed = 0;
    const seen = new Set<string>();
    for (;;) {
      const rows = await this.prisma.processingJob.findMany({
        where: {
          OR: [
            { status: 'PROCESSING', startedAt: { lt: ago(now, STALE_PROCESSING_MS) } },
            { status: 'PROCESSING', startedAt: null, queuedAt: { lt: ago(now, STALE_QUEUED_MS) } },
            { status: 'QUEUED', queuedAt: { lt: ago(now, STALE_QUEUED_MS) } },
          ],
          ...(seen.size > 0 ? { id: { notIn: [...seen] } } : {}),
        },
        select: { id: true, type: true, contractVersion: true },
        orderBy: { queuedAt: 'asc' },
        take: SWEEP_BATCH_SIZE,
      });
      const todo = rows.filter((row) => !seen.has(row.id));
      if (todo.length === 0) break;
      for (const row of todo) {
        // Every attempted id is excluded from later queries: a job that stays unfinished after being
        // handled (for example no result handler for its type) must not be picked again and again.
        seen.add(row.id);
        try {
          await this.timeOutJob(row, now);
          timedOut += 1;
        } catch (err) {
          failed += 1;
          this.logger.error(`Could not time out job ${row.id}: ${String(err)}`);
        }
      }
    }
    return { timedOut, failed };
  }

  async sweepStuckUploads(now: Date): Promise<{ failedUploads: number; failed: number }> {
    let failedUploads = 0;
    let failed = 0;
    const seen = new Set<string>();
    for (;;) {
      const rows = await this.prisma.garment.findMany({
        where: {
          status: 'UPLOADING',
          createdAt: { lt: ago(now, STUCK_UPLOAD_MAX_AGE_MS) },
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

  /** Fails one lost job through the normal result path and drops it from its queue. */
  async timeOutJob(
    row: { id: string; type: string; contractVersion: string },
    now: Date,
  ): Promise<void> {
    await this.jobResults.handle(timedOutEnvelope(row, now));
    const queueName = QUEUE_BY_JOB_TYPE[row.type as JobType];
    if (queueName) await this.queue.removeJob(queueName, row.id);
  }

  /** R2 first, then the row, and only while it is still UPLOADING. */
  async failStuckUpload({ id, userId }: { id: string; userId: string }): Promise<void> {
    if (!SAFE_ID.test(id) || !SAFE_ID.test(userId)) {
      throw new Error('Refusing to build an R2 path from an odd id');
    }
    await this.storage.deletePrefix(`users/${userId}/garments/${id}/`);
    await this.prisma.garment.updateMany({
      where: { id, status: 'UPLOADING' },
      data: { status: 'FAILED', errorMessage: 'Garment upload did not finish. Please try again.' },
    });
  }

  async sweepBodyPhotos(now: Date): Promise<{ bodyPhotosDeleted: number; failed: number }> {
    try {
      const bodyPhotosDeleted = await this.storage.deleteOlderThan(
        'tmp/body-photos/',
        ago(now, BODY_PHOTO_MAX_AGE_MS),
      );
      return { bodyPhotosDeleted, failed: 0 };
    } catch (err) {
      this.logger.error(`Could not sweep transient body photos: ${String(err)}`);
      return { bodyPhotosDeleted: 0, failed: 1 };
    }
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
