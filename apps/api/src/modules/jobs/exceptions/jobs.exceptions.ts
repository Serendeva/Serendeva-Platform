import { NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

/** Missing, malformed and not-owned ids are indistinguishable on purpose (no job enumeration). */
export class JobNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'JOB_NOT_FOUND';

  constructor() {
    super("Job doesn't exist or not owned.");
  }
}
