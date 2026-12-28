import { UnauthorizedException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

/**
 * The same answer for a missing, malformed, unknown or revoked key, so the response never tells a caller
 * which of those it was.
 */
export class InvalidApiKeyException extends UnauthorizedException implements HasErrorCode {
  readonly code = 'INVALID_API_KEY';

  constructor() {
    super('A valid API key is required.');
  }
}
