import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import {
  BODY_METRIC_BOUNDS,
  bodyMeasureResultSchema,
  JOB_TYPES,
  type BodyMeasureResult,
  type BodyMetricField,
} from '@serendeva/types';
import { JobResultService } from '../../../infrastructure/queue/job-result.service';
import type { JobResultHandler } from '../../../infrastructure/queue/job-result-handler.interface';
import { BODY_DETECT_MIN_CONFIDENCE } from './body-detect.constants';

type Job = { id: string; userId: string | null; entityId: string | null };

/** Why a scan result was not stored. Each code has its own user-facing text in `JobViewService`. */
type Rejection = 'INVALID_RESULT' | 'CONSENT_REVOKED' | 'LOW_CONFIDENCE' | 'INVALID_MEASUREMENTS';

/** The worker's result key for each body-metrics column it measures (CONTRACTS_AND_EVENTS.md §3.4). */
const MEASURED_FIELDS: ReadonlyArray<
  readonly [BodyMetricField, keyof BodyMeasureResult['measurements']]
> = [
  ['height', 'heightCm'],
  ['chest', 'chestCm'],
  ['waist', 'waistCm'],
  ['hips', 'hipsCm'],
  ['shoulderWidth', 'shoulderWidthCm'],
  ['armLength', 'armLengthCm'],
  ['inseam', 'inseamCm'],
  ['neckCirc', 'neckCircCm'],
];

/**
 * Turns a worker's `body:measure` result into the user's `BodyMetrics`, inside the job's transaction.
 * The worker is not trusted: its numbers must be inside the same bounds a manual entry obeys, and
 * nothing is stored for an account that has withdrawn consent, is pending deletion or is gone.
 *
 * Never throws on a bad result: a throw would roll back the job's terminal transition and leave it
 * PROCESSING until the nightly sweep replays the very same result into the very same throw. A result we
 * cannot use turns the job into a FAILED one instead, so the user sees it and can scan again.
 *
 * Only the eight measured columns change, with `source: 'photo'` and the confidence. Weight and foot
 * sizes are never touched. The raw numbers are then removed from `ProcessingJob.result` (kept 30 days):
 * the only copy lives in `BodyMetrics`, where the user can delete it.
 */
@Injectable()
export class BodyMeasureResultHandler implements JobResultHandler, OnModuleInit {
  readonly jobType = JOB_TYPES.BODY_MEASURE;
  private readonly logger = new Logger(BodyMeasureResultHandler.name);

  constructor(private readonly jobResults: JobResultService) {}

  onModuleInit(): void {
    this.jobResults.register(this);
  }

  async onCompleted(
    tx: Prisma.TransactionClient,
    job: Job,
    rawResult: unknown,
  ): Promise<{ entityId: string }> {
    const entityId = job.entityId ?? job.userId ?? job.id;

    const parsed = bodyMeasureResultSchema.safeParse(rawResult);
    if (!parsed.success) {
      this.logger.error(`body:measure job ${job.id}: result does not match the contract`);
      return this.reject(tx, job, entityId, 'INVALID_RESULT');
    }
    const { measurements, confidence, photosDeleted } = parsed.data;
    // The worker's attestation has no column to live in (no body-photo reference may be stored); the
    // API deletes the folder itself after every scan either way (BodyPhotoCleanupListener).
    if (!photosDeleted) this.logger.warn(`body:measure job ${job.id} did not attest photosDeleted`);

    if (job.userId === null || !(await this.mayStoreFor(tx, job.userId))) {
      return this.reject(tx, job, entityId, 'CONSENT_REVOKED');
    }
    if (confidence < BODY_DETECT_MIN_CONFIDENCE) {
      return this.reject(tx, job, entityId, 'LOW_CONFIDENCE');
    }
    const columns = this.toColumns(measurements);
    if (columns === null) return this.reject(tx, job, entityId, 'INVALID_MEASUREMENTS');

    const data = { ...columns, source: 'photo', confidence };
    const stored = await tx.bodyMetrics.upsert({
      where: { userId: job.userId },
      create: { userId: job.userId, ...data },
      update: data,
      select: { id: true },
    });
    await tx.processingJob.updateMany({
      where: { id: job.id },
      data: { result: { bodyMetricsId: stored.id, confidence } },
    });
    return { entityId };
  }

  async onFailed(
    _tx: Prisma.TransactionClient,
    job: Job,
    _error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }> {
    // Nothing was stored; the job's own error is shown through the sanitised job view.
    return { entityId: job.entityId ?? job.userId ?? job.id };
  }

  /** Consent is re-read now: it may have been withdrawn (or the account deleted) while the scan ran. */
  private async mayStoreFor(tx: Prisma.TransactionClient, userId: string): Promise<boolean> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { isActive: true, bodyDataConsentAt: true },
    });
    return user !== null && user.isActive && user.bodyDataConsentAt !== null;
  }

  /**
   * One absurd value means the landmark detection went wrong, so the other seven cannot be trusted
   * either: all or nothing, never a half-filled profile.
   */
  private toColumns(
    measurements: BodyMeasureResult['measurements'],
  ): Record<BodyMetricField, number> | null {
    const columns: Partial<Record<BodyMetricField, number>> = {};
    for (const [column, key] of MEASURED_FIELDS) {
      const value = measurements[key];
      const { min, max } = BODY_METRIC_BOUNDS[column];
      if (!Number.isFinite(value) || value < min || value > max) return null;
      columns[column] = value;
    }
    return columns as Record<BodyMetricField, number>;
  }

  /**
   * The job was already marked COMPLETED earlier in this same transaction; turning it into FAILED here,
   * before the commit, means nothing ever observes the intermediate state.
   */
  private async reject(
    tx: Prisma.TransactionClient,
    job: Job,
    entityId: string,
    code: Rejection,
  ): Promise<{ entityId: string }> {
    await tx.processingJob.updateMany({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        errorCode: code,
        errorMessage: code,
        result: Prisma.DbNull,
        completedAt: new Date(),
      },
    });
    return { entityId };
  }
}
