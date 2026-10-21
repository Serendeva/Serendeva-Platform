import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type JobsOptions, Queue } from 'bullmq';
import {
  CONTRACT_VERSION,
  DEFAULT_JOB_OPTIONS,
  type JobEnvelope,
  type JobType,
  type QueueName,
} from '@serendeva/types';

/**
 * Thin BullMQ producer. Queues are created lazily (no Redis connection at boot).
 * Heavy work is ALWAYS enqueued here, never run in-request (AGENT_GUIDELINES §2).
 */
@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly queues = new Map<string, Queue>();
  private readonly url: string;

  constructor(config: ConfigService) {
    this.url = config.get<string>('redis.url') ?? 'redis://localhost:6379';
  }

  private getQueue(name: QueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      const url = new URL(this.url);
      queue = new Queue(name, {
        // Plain options → BullMQ owns the connection (and sets maxRetriesPerRequest).
        connection: {
          host: url.hostname,
          port: Number(url.port) || 6379,
          username: url.username || undefined,
          password: url.password || undefined,
          maxRetriesPerRequest: null,
        },
        defaultJobOptions: structuredClone(DEFAULT_JOB_OPTIONS) as JobsOptions,
      });
      this.queues.set(name, queue);
    }
    return queue;
  }

  /** Enqueue a job. `jobId` MUST equal the ProcessingJob.id (registry §2.2) for idempotency. `data` is wrapped in the job envelope (CONTRACTS_AND_EVENTS.md §3.1). */
  async enqueue<T>(
    queue: QueueName,
    jobType: JobType,
    jobId: string,
    traceId: string,
    userId: string | null,
    data: T,
  ): Promise<void> {
    const envelope: JobEnvelope<T> = {
      contractVersion: CONTRACT_VERSION,
      jobId,
      traceId,
      userId,
      enqueuedAt: new Date().toISOString(),
      data,
    };
    await this.getQueue(queue).add(jobType, envelope, { jobId });
    this.logger.debug(`Enqueued ${jobType} (${jobId}) on ${queue}`);
  }

  /**
   * Registers (or updates) a recurring job. BullMQ stores the schedule in Redis under `schedulerId`, so
   * every API instance can call this at startup: the schedule exists once and fires once per tick, no
   * matter how many instances run. Cron is evaluated in UTC.
   */
  async upsertSchedule(
    queue: QueueName,
    schedulerId: string,
    jobType: JobType,
    pattern: string,
  ): Promise<void> {
    await this.getQueue(queue).upsertJobScheduler(
      schedulerId,
      { pattern, tz: 'UTC' },
      { name: jobType, data: {} },
    );
  }

  /**
   * Best-effort removal of a not-yet-running job, so work that was already given up on (e.g. a
   * job failed as timed out) is not rendered for nothing. Never throws: a job that is running
   * (locked), already gone, or a Redis blip must not fail the caller -- a late result for a
   * terminal job is ignored anyway.
   */
  async removeJob(queue: QueueName, jobId: string): Promise<void> {
    try {
      const job = await this.getQueue(queue).getJob(jobId);
      await job?.remove();
    } catch (err) {
      // A running job is locked and cannot be removed: expected, and its late result is ignored.
      if (/locked/i.test(String(err))) return;
      // Anything else (e.g. Redis down) means discarded work may still get rendered: make it visible.
      this.logger.warn(`Could not remove job ${jobId} from ${queue}: ${String(err)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
  }
}
