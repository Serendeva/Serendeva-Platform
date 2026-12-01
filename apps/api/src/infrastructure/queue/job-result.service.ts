import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CONTRACT_VERSION,
  resultEnvelopeSchema,
  type JobType,
  type ResultEnvelope,
} from '@serendeva/types';
import { PrismaService } from '../database/prisma.service';
import { JOB_ENDED_EVENT, type JobEndedEvent } from './job-ended.event';
import type { JobResultHandler } from './job-result-handler.interface';
import { ResultAssetsService, type ResultAssets } from './result-assets.service';

const DOMAIN_EVENT_BY_JOB_TYPE: Partial<Record<JobType, string>> = {
  'garment:process': 'garment.processed',
  'avatar:generate': 'avatar.processed',
  'avatar:render-try-on': 'avatar.try-on.processed',
};

/**
 * Idempotent job-result state machine, shared by the QueueEvents listener and
 * the HTTP callback controller (CONTRACTS_AND_EVENTS.md §4.3). Unknown jobId
 * or an already-terminal job are no-ops, never errors -- duplicates arrive
 * whenever both channels fire, a retry overlaps a slow ack, or the worker
 * restarts mid-report.
 */
/** What `handle` did with a result: only `applied` means the job's row and entity were changed. */
export type HandleOutcome =
  'applied' | 'unknown-job' | 'already-terminal' | 'no-handler' | 'lost-race';

@Injectable()
export class JobResultService {
  private readonly logger = new Logger(JobResultService.name);
  private readonly handlers = new Map<JobType, JobResultHandler>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    private readonly resultAssets: ResultAssetsService,
  ) {}

  register(handler: JobResultHandler): void {
    if (this.handlers.has(handler.jobType)) {
      throw new Error(`JobResultHandler already registered for job type: ${handler.jobType}`);
    }
    this.handlers.set(handler.jobType, handler);
  }

  /**
   * Records that a worker actually picked the job up (BullMQ `active`, fired per attempt).
   * Only touches non-terminal rows, so a late event can never resurrect a finished job.
   */
  async markProcessing(jobId: string): Promise<void> {
    await this.prisma.processingJob.updateMany({
      where: { id: jobId, status: { in: ['QUEUED', 'PROCESSING'] } },
      data: { status: 'PROCESSING', startedAt: new Date() },
    });
  }

  /**
   * Applies a result BullMQ still holds for a job whose live event was missed (API down or restarting
   * while the worker finished). Same checks as the event path: the payload must be a result envelope
   * and must name the very job it was stored under. `rejected` = refused, nothing changed.
   */
  async applyWorkerReturn(
    jobId: string,
    returnvalue: unknown,
  ): Promise<HandleOutcome | 'rejected'> {
    const parsed = resultEnvelopeSchema.safeParse(returnvalue);
    if (!parsed.success) {
      this.logger.error(
        `Job ${jobId} completed with a payload that fails resultEnvelopeSchema: ${parsed.error.message}`,
      );
      return 'rejected';
    }
    // The queue entry's own jobId is authoritative; the envelope's self-reported jobId must agree
    // with it before we apply the result -- mirrors the check the signed HTTP callback does.
    if (parsed.data.jobId !== jobId) {
      this.logger.error(
        `Job ${jobId} completed but envelope jobId (${parsed.data.jobId}) does not match; refusing to apply the result.`,
      );
      return 'rejected';
    }
    return this.handle(parsed.data);
  }

  /** Applies a failure BullMQ recorded (its reason is the worker's own, never replaced by TIMED_OUT). */
  async applyWorkerFailure(
    jobId: string,
    type: string,
    failedReason: string,
    processedOn?: number,
  ): Promise<HandleOutcome> {
    return this.handle({
      contractVersion: CONTRACT_VERSION,
      jobId,
      type,
      status: 'FAILED',
      entityId: null,
      result: null,
      error: { code: 'WORKER_FAILED', message: failedReason, retryable: false },
      startedAt: new Date(processedOn ?? Date.now()).toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'unknown',
    });
  }

  async handle(received: ResultEnvelope): Promise<HandleOutcome> {
    const job = await this.prisma.processingJob.findUnique({ where: { id: received.jobId } });
    if (!job) {
      this.logger.warn(`Result for unknown jobId ${received.jobId} (type ${received.type})`);
      return 'unknown-job';
    }
    if (job.status === 'COMPLETED' || job.status === 'FAILED') {
      this.logger.debug(`Ignoring duplicate result for already-terminal job ${received.jobId}`);
      return 'already-terminal';
    }

    const handler = this.handlers.get(received.type as JobType);
    if (!handler) {
      this.logger.error(
        `No JobResultHandler registered for job type ${received.type} (jobId ${received.jobId})`,
      );
      return 'no-handler';
    }

    if (
      job.contractVersion &&
      received.contractVersion.split('.')[0] !== job.contractVersion.split('.')[0]
    ) {
      this.logger.error(
        `contractVersion major mismatch for job ${received.jobId}: job=${job.contractVersion} result=${received.contractVersion}`,
      );
    }

    const { envelope, stagedKeys } = await this.settleResultAssets(handler, job, received);

    // Contract intends `error` to always be set on a FAILED envelope, but the
    // envelope schema doesn't encode that dependency in its types -- fall back
    // to a synthesized error rather than a non-null assertion (CODE_STANDARDS: no `!`).
    const failureError = envelope.error ?? {
      code: 'UNKNOWN',
      message: 'FAILED result envelope is missing error details',
      retryable: false,
    };

    const entityId = await this.prisma.$transaction(async (tx) => {
      // Atomic conditional transition: only one of two truly-concurrent
      // deliveries (QueueEvents listener + HTTP callback firing at the same
      // instant) can match a still-non-terminal row and "win" the update.
      // The earlier findUnique/terminal check above handles the common,
      // non-racing case cheaply; this guard closes the narrow TOCTOU window
      // between that check and this transaction opening.
      const { count } = await tx.processingJob.updateMany({
        where: { id: envelope.jobId, status: { notIn: ['COMPLETED', 'FAILED'] } },
        data:
          envelope.status === 'COMPLETED'
            ? { status: 'COMPLETED', result: envelope.result as object, completedAt: new Date() }
            : {
                status: 'FAILED',
                errorCode: failureError.code,
                errorMessage: failureError.message,
                completedAt: new Date(),
              },
      });
      if (count === 0) {
        // Lost the race: another concurrent delivery already transitioned
        // this job to terminal between our findUnique and this transaction.
        // Do not call the handler and do not emit -- it already happened.
        return null;
      }

      const outcome =
        envelope.status === 'COMPLETED'
          ? await handler.onCompleted(tx, job, envelope.result)
          : await handler.onFailed(tx, job, failureError);
      return outcome.entityId;
    });

    if (entityId === null) {
      this.logger.debug(`Lost transition race for job ${envelope.jobId}; skipping handler`);
      await this.resultAssets.release(stagedKeys);
      return 'lost-race';
    }

    // The result is committed (or was already applied by the delivery that won): the staged files in the
    // worker bucket have done their job.
    await this.resultAssets.release(stagedKeys);

    const domainEvent = DOMAIN_EVENT_BY_JOB_TYPE[envelope.type as JobType];
    if (domainEvent && envelope.status === 'COMPLETED') {
      this.events.emit(domainEvent, { entityId });
    }
    this.announceJobEnded(job.id, job.userId);
    return 'applied';
  }

  /**
   * Before the transaction (never an S3 call inside a Prisma transaction): proves that the files a
   * completed result names belong to the job, and copies them into the assets bucket. A result that
   * fails the proof is turned into a failure, so the entity is never marked ready with a key that is
   * not in the assets bucket. A storage outage throws, and the delivery is retried.
   */
  private async settleResultAssets(
    handler: JobResultHandler,
    job: { id: string; userId: string | null; entityId: string | null },
    received: ResultEnvelope,
  ): Promise<{ envelope: ResultEnvelope; stagedKeys: readonly string[] }> {
    if (received.status !== 'COMPLETED' || !handler.resultAssets) {
      return { envelope: received, stagedKeys: [] };
    }
    let assets: ResultAssets;
    try {
      assets = handler.resultAssets(job, received.result);
    } catch {
      // A malformed result: `onCompleted` parses the same data and rejects it as it always did.
      return { envelope: received, stagedKeys: [] };
    }
    const promoted = await this.resultAssets.promote(assets);
    if (promoted.status === 'promoted') return { envelope: received, stagedKeys: promoted.keys };
    return {
      envelope: {
        ...received,
        status: 'FAILED',
        result: null,
        error: {
          code: promoted.code,
          message:
            promoted.code === 'RESULT_KEYS_INVALID'
              ? 'The worker returned files that do not belong to this job.'
              : 'The worker did not leave the files it reported.',
          retryable: false,
        },
      },
      stagedKeys: [],
    };
  }

  /**
   * Tells the rest of the API this job just reached a terminal state (the realtime layer pushes it
   * to the owner). Called only by the delivery that won the transition and only after the commit,
   * so a listener always reads the final row and a duplicate delivery can never announce twice.
   * Best effort: a throwing listener must not turn an already-committed result into a failure.
   */
  private announceJobEnded(jobId: string, userId: string | null): void {
    // No owner, nobody to tell (and the realtime layer addresses rooms by user id).
    if (userId === null) return;
    const event: JobEndedEvent = { jobId, userId };
    try {
      this.events.emit(JOB_ENDED_EVENT, event);
    } catch (err) {
      this.logger.error(`A "${JOB_ENDED_EVENT}" listener failed for job ${jobId}: ${String(err)}`);
    }
  }
}
