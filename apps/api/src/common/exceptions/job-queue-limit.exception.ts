import { HttpException, HttpStatus } from '@nestjs/common';
import type { HasErrorCode } from './has-error-code.interface';

export class JobQueueLimitException extends HttpException implements HasErrorCode {
  readonly code = 'JOB_QUEUE_LIMIT';

  constructor() {
    super('Per-user active-job quota reached.', HttpStatus.TOO_MANY_REQUESTS);
  }
}
