import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type JobSchedulerJson, type JobsOptions, Queue } from 'bullmq';
import { bullPrefixOption, toBullConnection } from './redis-connection';
import {
  CONTRACT_VERSION,
  DEFAULT_JOB_OPTIONS,
  type JobEnvelope,
  type JobType,
  type QueueName,
} from '@serendeva/types';

const SCHEDULE_TZ = 'UTC';

/** What the queue itself says about a job (BullMQ is the source of truth for whether work is still coming). */
export type QueueJobSnapshot =
  | { readonly state: 'missing' }
  /** Waiting, delayed, prioritized, waiting on children or running: a result may still arrive. */
  | { readonly state: 'in-flight' }
  | { readonly state: 'completed'; readonly returnvalue: unknown }
  | {
      readonly state: 'failed';
      readonly failedReason: string;
      readonly name: string;
      readonly processedOn: number | undefined;
    };

/**
 * Thin BullMQ producer. Queues are created lazily (no Redis connection at boot).
 * Heavy work is ALWAYS enqueued here, never run in-request (AGENT_GUIDELINES §2).
 */
@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly queues = new Map<string, Queue>();
  private readonly url: string;
  private readonly prefix: string | undefined;

  constructor(config: ConfigService) {
    this.url = config.get<string>('redis.url') ?? 'redis://localhost:6379';
    this.prefix = config.get<string>('redis.queuePrefix');
  }

  private getQueue(name: QueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, {
        connection: toBullConnection(this.url),
        ...bullPrefixOption(this.prefix),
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
   * Makes the queue's recurring jobs exactly `schedules`. BullMQ stores each schedule in Redis under its
   * `id`, so every API instance can call this at startup: a schedule exists once and fires once per
   * tick however many instances run. Cron is evaluated in UTC.
   *
   * An unchanged schedule is left untouched (re-upserting recomputes the next run from "now", which
   * would push an overdue run to tomorrow), a changed one is updated, and one that is no longer
   * declared is removed (otherwise a renamed job keeps firing under its old id). Only call this for a
   * queue the API owns entirely.
   */
  async syncSchedules(
    queue: QueueName,
    schedules: readonly {
      id: string;
      jobType: JobType;
      pattern: string;
      data?: Readonly<Record<string, unknown>>;
    }[],
  ): Promise<void> {
    const target = this.getQueue(queue);
    // BullMQ lists keys, then loads each one: a schedule another instance removes in between comes back
    // as undefined, despite the declared type.
    const listed: ReadonlyArray<JobSchedulerJson | undefined> = await target.getJobSchedulers();
    const existing = new Map(
      listed.flatMap((entry) => (entry === undefined ? [] : [[entry.key, entry] as const])),
    );
    for (const schedule of schedules) {
      const current = existing.get(schedule.id);
      const data = schedule.data ?? {};
      if (
        current?.pattern === schedule.pattern &&
        current.tz === SCHEDULE_TZ &&
        JSON.stringify(current.template?.data ?? {}) === JSON.stringify(data)
      ) {
        continue;
      }
      await target.upsertJobScheduler(
        schedule.id,
        { pattern: schedule.pattern, tz: SCHEDULE_TZ },
        { name: schedule.jobType, data },
      );
    }
    const declared = new Set(schedules.map((schedule) => schedule.id));
    for (const key of existing.keys()) {
      if (!declared.has(key)) await target.removeJobScheduler(key);
    }
  }

  /**
   * Looks a job up in BullMQ. Used by the nightly sweep to tell a job that is merely slow or queued
   * (leave it) from one whose result was missed (replay it) and one that is truly gone (time it out).
   * A state it does not recognise counts as in flight: never declare work lost on a guess.
   */
  async inspectJob(queue: QueueName, jobId: string): Promise<QueueJobSnapshot> {
    const job = await this.getQueue(queue).getJob(jobId);
    if (!job) return { state: 'missing' };
    const state = await job.getState();
    if (state === 'completed') return { state: 'completed', returnvalue: job.returnvalue };
    if (state === 'failed') {
      return {
        state: 'failed',
        failedReason: job.failedReason,
        name: job.name,
        processedOn: job.processedOn,
      };
    }
    return { state: 'in-flight' };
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
