import { ConflictException } from '@nestjs/common';
import type { HasErrorCode } from './has-error-code.interface';

export class JobAlreadyActiveException extends ConflictException implements HasErrorCode {
  readonly code = 'JOB_ALREADY_ACTIVE';

  constructor() {
    super('A job for this resource is already queued or running.');
  }
}
