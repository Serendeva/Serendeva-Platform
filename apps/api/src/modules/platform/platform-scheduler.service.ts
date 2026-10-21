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

  async onModuleInit(): Promise<void> {
    if (this.config.get<boolean>('platform.workerEnabled') === false) return;
    for (const schedule of PLATFORM_SCHEDULES) {
      try {
        await this.queues.upsertSchedule(
          QUEUE_NAMES.PLATFORM,
          schedule.id,
          schedule.jobType,
          schedule.pattern,
        );
      } catch (err) {
        // Redis being down at boot must not keep the API from serving requests; the next start retries.
        this.logger.error(`Could not register schedule ${schedule.id}: ${String(err)}`);
      }
    }
  }
}
