import { Module } from '@nestjs/common';
import { JobsPruneHandler } from './handlers/jobs-prune.handler';
import { PLATFORM_JOB_HANDLERS } from './platform-job-handler.interface';
import { PlatformScheduler } from './platform-scheduler.service';
import { PlatformWorker } from './platform-worker.service';

/**
 * The `platform` queue: the API's own background work (retention sweeps now; account purges and
 * orphan sweeps next). Add a job type by writing a `PlatformJobHandler` and listing it here.
 */
@Module({
  providers: [
    JobsPruneHandler,
    {
      provide: PLATFORM_JOB_HANDLERS,
      useFactory: (...handlers: JobsPruneHandler[]) => handlers,
      inject: [JobsPruneHandler],
    },
    PlatformWorker,
    PlatformScheduler,
  ],
})
export class PlatformModule {}
