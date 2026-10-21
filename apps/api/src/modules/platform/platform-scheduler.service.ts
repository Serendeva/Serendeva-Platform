import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QUEUE_NAMES } from '@serendeva/types';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { PLATFORM_SCHEDULES } from './platform.schedule';

/**
 * Registers the recurring `platform` jobs at startup. Safe on every instance: the schedule is keyed by
 * id in Redis, so N instances still produce one job per tick, and a redeploy only updates it.
 */
@Injectable()
export class PlatformScheduler implements OnModuleInit {
  private readonly logger = new Logger(PlatformScheduler.name);

  constructor(
    private readonly config: ConfigService,
    private readonly queues: QueueService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<boolean>('platform.workerEnabled') === false) return;
    // Deliberately not awaited. BullMQ commands wait for Redis forever when it is unreachable, so
    // awaiting here would hold the whole API's startup (and its health endpoint) hostage to Redis.
    // Once Redis is back the queued command completes; a failure is logged and the next start retries.
    this.queues.syncSchedules(QUEUE_NAMES.PLATFORM, PLATFORM_SCHEDULES).catch((err: unknown) => {
      this.logger.error(`Could not register the platform schedules: ${String(err)}`);
    });
  }
}
