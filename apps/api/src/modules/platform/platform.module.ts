import { Module } from '@nestjs/common';
import { CalendarModule } from '../calendar/calendar.module';
import { DataExportModule } from '../data-export/data-export.module';
import { AssetsSweepOrphansHandler } from './handlers/assets-sweep-orphans.handler';
import { JobsPruneHandler } from './handlers/jobs-prune.handler';
import { UserExportHandler } from './handlers/user-export.handler';
import { UserPurgeHandler } from './handlers/user-purge.handler';
import { PLATFORM_JOB_HANDLERS, type PlatformJobHandler } from './platform-job-handler.interface';
import { R2OrphanSweeper } from './r2-orphan-sweeper.service';
import { PlatformScheduler } from './platform-scheduler.service';
import { PlatformWorker } from './platform-worker.service';

/**
 * The `platform` queue: the API's own background work (retention sweeps now; account purges and
 * orphan sweeps next). Add a job type by writing a `PlatformJobHandler` and listing it here.
 */
@Module({
  imports: [CalendarModule, DataExportModule],
  providers: [
    JobsPruneHandler,
    UserPurgeHandler,
    UserExportHandler,
    R2OrphanSweeper,
    AssetsSweepOrphansHandler,
    {
      provide: PLATFORM_JOB_HANDLERS,
      useFactory: (...handlers: PlatformJobHandler[]) => handlers,
      inject: [JobsPruneHandler, UserPurgeHandler, UserExportHandler, AssetsSweepOrphansHandler],
    },
    PlatformWorker,
    PlatformScheduler,
  ],
})
export class PlatformModule {}
