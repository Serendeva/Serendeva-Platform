import { Global, Module } from '@nestjs/common';
import { QueueService } from './queue.service';
import { JobResultService } from './job-result.service';
import { ResultAssetsService } from './result-assets.service';

@Global()
@Module({
  providers: [QueueService, JobResultService, ResultAssetsService],
  exports: [QueueService, JobResultService, ResultAssetsService],
})
export class QueueModule {}
