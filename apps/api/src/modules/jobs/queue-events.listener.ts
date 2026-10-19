import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, QueueEvents } from 'bullmq';
import { CONTRACT_VERSION, resultEnvelopeSchema, type QueueName } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';

/** Every queue that currently has a registered JobResultHandler. */
const LISTENED_QUEUES: readonly QueueName[] = ['garment', 'avatar', 'outfit'];

/**
 * Subscribes to BullMQ's `completed`/`failed` events -- the primary result
 * channel (CONTRACTS_AND_EVENTS.md §4.1) -- and to `active`, which stamps the
 * real start time on the ProcessingJob (used by stale-job detection). The event payload only carries a
 * stringified `returnvalue`/`failedReason`, so `completed` re-fetches the
 * full Job to parse its return value with the shared result-envelope schema.
 */
@Injectable()
export class QueueEventsListener implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueEventsListener.name);
  private readonly connectionUrl: string;
  private readonly events: QueueEvents[] = [];
  private readonly queues: Queue[] = [];

  constructor(
    private readonly jobResults: JobResultService,
    config: ConfigService,
  ) {
    this.connectionUrl = config.get<string>('redis.url') ?? 'redis://localhost:6379';
  }

  onModuleInit(): void {
    const url = new URL(this.connectionUrl);
    const connection = {
      host: url.hostname,
      port: Number(url.port) || 6379,
      username: url.username || undefined,
      password: url.password || undefined,
      maxRetriesPerRequest: null as null,
    };

    for (const queueName of LISTENED_QUEUES) {
      const queue = new Queue(queueName, { connection });
      const queueEvents = new QueueEvents(queueName, { connection });

      // `Queue`/`QueueEvents` are EventEmitters; ioredis connection errors emit 'error' on
      // them. By Node's EventEmitter contract, an 'error' event with zero listeners throws
      // synchronously and crashes the process -- a Redis blip must not take down the API.
      queue.on('error', (err: Error) => {
        this.logger.error(`Queue "${queueName}" connection error: ${err.message}`, err.stack);
      });
      queueEvents.on('error', (err: Error) => {
        this.logger.error(`QueueEvents "${queueName}" connection error: ${err.message}`, err.stack);
      });

      // These handlers are async but the 'on' callback itself can't be -- `.catch()` is
      // required so a rejection (e.g. a malformed worker result failing schema parsing
      // inside JobResultService's $transaction) is logged instead of becoming an unhandled
      // promise rejection, which crashes the process under Node's default
      // --unhandled-rejections=throw.
      queueEvents.on('active', ({ jobId }) => {
        this.jobResults.markProcessing(jobId).catch((err: unknown) => {
          this.logger.error(
            `Unhandled error handling 'active' event for job ${jobId}: ${String(err)}`,
            err instanceof Error ? err.stack : undefined,
          );
        });
      });
      queueEvents.on('completed', ({ jobId }) => {
        this.handleCompleted(queue, jobId).catch((err: unknown) => {
          this.logger.error(
            `Unhandled error handling 'completed' event for job ${jobId}: ${String(err)}`,
            err instanceof Error ? err.stack : undefined,
          );
        });
      });
      queueEvents.on('failed', ({ jobId, failedReason }) => {
        this.handleFailed(queue, jobId, failedReason).catch((err: unknown) => {
          this.logger.error(
            `Unhandled error handling 'failed' event for job ${jobId}: ${String(err)}`,
            err instanceof Error ? err.stack : undefined,
          );
        });
      });

      this.queues.push(queue);
      this.events.push(queueEvents);
    }
  }

  private async handleCompleted(queue: Queue, jobId: string): Promise<void> {
    const job = await queue.getJob(jobId);
    if (!job) return;
    const parsed = resultEnvelopeSchema.safeParse(job.returnvalue);
    if (!parsed.success) {
      this.logger.error(
        `Job ${jobId} completed with a payload that fails resultEnvelopeSchema: ${parsed.error.message}`,
      );
      return;
    }
    // The BullMQ event's own jobId is authoritative; the envelope's self-reported jobId must
    // agree with it before we apply the result -- mirrors the same cross-check the signed HTTP
    // callback path already does in jobs.controller.ts.
    if (parsed.data.jobId !== jobId) {
      this.logger.error(
        `Job ${jobId} completed but envelope jobId (${parsed.data.jobId}) does not match; refusing to apply the result.`,
      );
      return;
    }
    await this.jobResults.handle(parsed.data);
  }

  private async handleFailed(queue: Queue, jobId: string, failedReason: string): Promise<void> {
    const job = await queue.getJob(jobId);
    if (!job) return;
    await this.jobResults.handle({
      contractVersion: CONTRACT_VERSION,
      jobId,
      type: job.name,
      status: 'FAILED',
      entityId: null,
      result: null,
      error: { code: 'WORKER_FAILED', message: failedReason, retryable: false },
      startedAt: new Date(job.processedOn ?? Date.now()).toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'unknown',
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.events.map((e) => e.close()), ...this.queues.map((q) => q.close())]);
  }
}
