import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import { QUEUE_NAMES } from '@serendeva/types';
import { bullPrefixOption, toBullConnection } from '../../infrastructure/queue/redis-connection';
import { withTimeout } from '../../infrastructure/cache/with-timeout';
import { PLATFORM_QUEUE_CONCURRENCY } from './platform.constants';
import { PLATFORM_JOB_HANDLERS, type PlatformJobHandler } from './platform-job-handler.interface';

/** How long shutdown waits for running jobs before giving up (Docker's default stop grace is 10 s). */
export const WORKER_CLOSE_TIMEOUT_MS = 8_000;

/**
 * The consumer of the `platform` queue: the API's own deferrable work (retention sweeps, account
 * purges) runs here instead of inside a request (CONTRACTS_AND_EVENTS.md §2.1). It only routes a job
 * to the handler registered for its name; each handler owns what the job does.
 */
@Injectable()
export class PlatformWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlatformWorker.name);
  private readonly handlers = new Map<string, PlatformJobHandler>();
  private worker?: Worker;

  constructor(
    private readonly config: ConfigService,
    @Inject(PLATFORM_JOB_HANDLERS) handlers: readonly PlatformJobHandler[],
  ) {
    for (const handler of handlers) {
      if (this.handlers.has(handler.jobType)) {
        throw new Error(`Two platform handlers registered for ${handler.jobType}`);
      }
      this.handlers.set(handler.jobType, handler);
    }
  }

  onModuleInit(): void {
    if (this.config.get<boolean>('platform.workerEnabled') === false) return;
    this.worker = new Worker(QUEUE_NAMES.PLATFORM, (job) => this.dispatch(job), {
      connection: toBullConnection(
        this.config.get<string>('redis.url') ?? 'redis://localhost:6379',
      ),
      ...bullPrefixOption(this.config.get<string>('redis.queuePrefix')),
      concurrency: PLATFORM_QUEUE_CONCURRENCY,
    });
    // An 'error' event with no listener would crash the process on a Redis blip.
    this.worker.on('error', (err: Error) => {
      this.logger.error(`Platform worker connection error: ${err.message}`, err.stack);
    });
    this.worker.on('failed', (job, err) => {
      const finalAttempt = job !== undefined && job.attemptsMade >= (job.opts.attempts ?? 1);
      const message = `Platform job ${job?.name ?? 'unknown'} (${job?.id ?? '?'}) failed: ${err.message}`;
      if (finalAttempt || err instanceof UnrecoverableError) {
        // A half-finished purge or sweep is a compliance problem: this is the line an alert watches.
        this.logger.error(`${message} -- giving up`);
      } else {
        this.logger.warn(`${message} -- will retry`);
      }
    });
  }

  /** Runs the handler for `job.name`. An unknown name is a deploy mistake, so it is not retried. */
  async dispatch(job: Job): Promise<unknown> {
    const handler = this.handlers.get(job.name);
    if (!handler) throw new UnrecoverableError(`No platform handler for job type "${job.name}"`);
    return handler.handle(job);
  }

  /**
   * Stops taking jobs and waits for the running ones. Done in `onModuleDestroy`, not
   * `onApplicationShutdown`: Nest tears down the global modules (database, queue connections) after
   * every feature module's `onModuleDestroy` but before `onApplicationShutdown`, and a job still
   * running by then would find its database closed.
   */
  async onModuleDestroy(): Promise<void> {
    if (!this.worker) return;
    try {
      await withTimeout(this.worker.close(), WORKER_CLOSE_TIMEOUT_MS, 'Platform worker close');
    } catch (err) {
      // With Redis unreachable, close() never finishes; do not hold the process hostage. A job cut off
      // here is picked up again by BullMQ's stalled-job check, which is why handlers must be re-runnable.
      this.logger.warn(`Platform worker did not close cleanly: ${String(err)}`);
    }
  }
}
