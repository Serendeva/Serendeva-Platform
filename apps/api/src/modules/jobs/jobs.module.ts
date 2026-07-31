import { Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { InternalCallbackGuard } from './guards/internal-callback.guard';
import { QueueEventsListener } from './queue-events.listener';

/** Internal job-result delivery: signed HTTP callback + QueueEvents listener. */
@Module({
  controllers: [JobsController],
  providers: [InternalCallbackGuard, QueueEventsListener],
})
export class JobsModule {}
