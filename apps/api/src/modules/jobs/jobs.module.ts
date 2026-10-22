import { Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { JobStatusController } from './job-status.controller';
import { InternalCallbackGuard } from './guards/internal-callback.guard';
import { JobViewService } from './job-view.service';
import { JobsService } from './jobs.service';
import { QueueEventsListener } from './queue-events.listener';

/**
 * Job results in (signed worker callback + QueueEvents listener) and job status out
 * (`GET /jobs`). `JobsService` is exported so the realtime listener can load the same
 * client-safe, owner-scoped view `GET /jobs/:id` returns when it emits `job:completed`.
 */
@Module({
  controllers: [JobsController, JobStatusController],
  providers: [InternalCallbackGuard, QueueEventsListener, JobsService, JobViewService],
  exports: [JobViewService, JobsService],
})
export class JobsModule {}
