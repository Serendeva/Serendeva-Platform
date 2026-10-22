import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QUEUE_NAMES } from '@serendeva/types';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { PLATFORM_SCHEDULES } from './platform.schedule';

/** How long shutdown waits for a schedule sync that is still running before it closes the queues anyway. */
export const SYNC_SHUTDOWN_WAIT_MS = 2_000;

/**
 * Registers the recurring `platform` jobs at startup. Safe on every instance: the schedule is keyed by
 * id in Redis, so N instances still produce one job per tick, and a redeploy only updates it.
 */
@Injectable()
export class PlatformScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlatformScheduler.name);
  /** The background sync, once started. It never rejects: a failure is logged inside it. */
  private sync: Promise<void> | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly queues: QueueService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<boolean>('platform.workerEnabled') === false) return;
    // Deliberately not awaited. BullMQ commands wait for Redis forever when it is unreachable, so
    // awaiting here would hold the whole API's startup (and its health endpoint) hostage to Redis.
    // Once Redis is back the queued command completes; a failure is logged and the next start retries.
    this.sync = this.queues
      .syncSchedules(QUEUE_NAMES.PLATFORM, PLATFORM_SCHEDULES)
      .catch((err: unknown) => {
        this.logger.error(`Could not register the platform schedules: ${String(err)}`);
      });
  }

  /**
   * Lets a sync that is mid-flight finish before the queues close, so a quick stop does not cut its
   * Redis commands off ("Connection is closed"). Bounded, because with Redis unreachable the sync
   * would otherwise never settle and shutdown would hang with it.
   */
  async onModuleDestroy(): Promise<void> {
    if (!this.sync) return;
    let timer: NodeJS.Timeout | undefined;
    const giveUp = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SYNC_SHUTDOWN_WAIT_MS);
    });
    try {
      await Promise.race([this.sync, giveUp]);
    } finally {
      clearTimeout(timer);
    }
  }
}
