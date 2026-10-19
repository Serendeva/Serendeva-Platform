import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { JobType, ResultEnvelope } from '@serendeva/types';
import { PrismaService } from '../database/prisma.service';
import { JOB_ENDED_EVENT, type JobEndedEvent } from './job-ended.event';
import type { JobResultHandler } from './job-result-handler.interface';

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
@Injectable()
export class JobResultService {
  private readonly logger = new Logger(JobResultService.name);
  private readonly handlers = new Map<JobType, JobResultHandler>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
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

  async handle(envelope: ResultEnvelope): Promise<void> {
    const job = await this.prisma.processingJob.findUnique({ where: { id: envelope.jobId } });
    if (!job) {
      this.logger.warn(`Result for unknown jobId ${envelope.jobId} (type ${envelope.type})`);
      return;
    }
    if (job.status === 'COMPLETED' || job.status === 'FAILED') {
      this.logger.debug(`Ignoring duplicate result for already-terminal job ${envelope.jobId}`);
      return;
    }

    const handler = this.handlers.get(envelope.type as JobType);
    if (!handler) {
      this.logger.error(
        `No JobResultHandler registered for job type ${envelope.type} (jobId ${envelope.jobId})`,
      );
      return;
    }

    if (
      job.contractVersion &&
      envelope.contractVersion.split('.')[0] !== job.contractVersion.split('.')[0]
    ) {
      this.logger.error(
        `contractVersion major mismatch for job ${envelope.jobId}: job=${job.contractVersion} result=${envelope.contractVersion}`,
      );
    }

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
      return;
    }

    const domainEvent = DOMAIN_EVENT_BY_JOB_TYPE[envelope.type as JobType];
    if (domainEvent && envelope.status === 'COMPLETED') {
      this.events.emit(domainEvent, { entityId });
    }
    this.announceJobEnded(job.id, job.userId);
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
