import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { type JobsOptions, Queue } from "bullmq";
import {
  DEFAULT_JOB_OPTIONS,
  type JobType,
  type QueueName,
} from "@serendeva/types";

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
    this.url = config.get<string>("redis.url") ?? "redis://localhost:6379";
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

  /** Enqueue a job. `jobId` MUST equal the ProcessingJob.id (registry §2.2) for idempotency. */
  async enqueue<T>(
    queue: QueueName,
    jobType: JobType,
    jobId: string,
    data: T,
  ): Promise<void> {
    await this.getQueue(queue).add(jobType, data, { jobId });
    this.logger.debug(`Enqueued ${jobType} (${jobId}) on ${queue}`);
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
  }
}
