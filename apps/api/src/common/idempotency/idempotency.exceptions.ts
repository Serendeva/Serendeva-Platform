import { ConflictException } from '@nestjs/common';
import type { HasErrorCode } from '../exceptions/has-error-code.interface';

/** The `Idempotency-Key` was already used for a different request (other body, file or endpoint). */
export class IdempotencyConflictException extends ConflictException implements HasErrorCode {
  readonly code = 'IDEMPOTENCY_CONFLICT';

  constructor() {
    super('This Idempotency-Key was already used for a different request.');
  }
}

/** The first request with this key is still running: retry shortly to get its result. */
export class IdempotencyInProgressException extends ConflictException implements HasErrorCode {
  readonly code = 'IDEMPOTENCY_IN_PROGRESS';

  constructor() {
    super('A request with this Idempotency-Key is still being processed. Retry shortly.');
  }
}
