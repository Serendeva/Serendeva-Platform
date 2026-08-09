import { Global, Module } from '@nestjs/common';
import { QueueService } from './queue.service';
import { JobResultService } from './job-result.service';

@Global()
@Module({
  providers: [QueueService, JobResultService],
  exports: [QueueService, JobResultService],
})
export class QueueModule {}
