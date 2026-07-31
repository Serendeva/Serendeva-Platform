import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, QueueEvents } from 'bullmq';
import { resultEnvelopeSchema, type QueueName } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';

/** Every queue that currently has a registered JobResultHandler (Task 6 adds 'garment'). */
const LISTENED_QUEUES: readonly QueueName[] = ['garment'];

/**
 * Subscribes to BullMQ's `completed`/`failed` events -- the primary result
 * channel (CONTRACTS_AND_EVENTS.md §4.1). The event payload only carries a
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

      queueEvents.on('completed', ({ jobId }) => {
        void this.handleCompleted(queue, jobId);
      });
      queueEvents.on('failed', ({ jobId, failedReason }) => {
        void this.handleFailed(queue, jobId, failedReason);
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
    await this.jobResults.handle(parsed.data);
  }

  private async handleFailed(queue: Queue, jobId: string, failedReason: string): Promise<void> {
    const job = await queue.getJob(jobId);
    if (!job) return;
    await this.jobResults.handle({
      contractVersion: '1.0.0',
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
