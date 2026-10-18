import { Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { JobStatusController } from './job-status.controller';
import { InternalCallbackGuard } from './guards/internal-callback.guard';
import { JobViewService } from './job-view.service';
import { JobsService } from './jobs.service';
import { QueueEventsListener } from './queue-events.listener';

/**
 * Job results in (signed worker callback + QueueEvents listener) and job status out
 * (`GET /jobs`). `JobViewService` is exported so the WebSocket gateway can emit the same
 * client-safe projection for `job:completed`.
 */
@Module({
  controllers: [JobsController, JobStatusController],
  providers: [InternalCallbackGuard, QueueEventsListener, JobsService, JobViewService],
  exports: [JobViewService],
})
export class JobsModule {}
