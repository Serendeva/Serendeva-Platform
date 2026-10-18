import { ServiceUnavailableException } from '@nestjs/common';
import type { HasErrorCode } from './has-error-code.interface';

/** Persistent write contention (not a quota breach): the caller should simply retry shortly. */
export class ConcurrentRequestsException
  extends ServiceUnavailableException
  implements HasErrorCode
{
  readonly code = 'SERVICE_UNAVAILABLE';

  constructor() {
    super('Too many simultaneous requests for this account. Please try again in a moment.');
  }
}
