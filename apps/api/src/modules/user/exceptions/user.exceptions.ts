import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class UserNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'USER_NOT_FOUND';

  constructor() {
    super("User doesn't exist.");
  }
}

export class ConsentRequiredException extends ForbiddenException implements HasErrorCode {
  readonly code = 'CONSENT_REQUIRED';

  constructor() {
    super('Body-data consent is required. Grant it via PUT /users/me/consents/body-data.');
  }
}

export class BodyMetricsNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'BODY_METRICS_NOT_FOUND';

  constructor() {
    super('No body metrics on file.');
  }
}

export class AccountDeactivatedException extends ForbiddenException implements HasErrorCode {
  readonly code = 'ACCOUNT_DEACTIVATED';

  constructor() {
    super('This account is pending deletion. Log in again to cancel deletion first.');
  }
}

export class EmailNotVerifiedException extends ForbiddenException implements HasErrorCode {
  readonly code = 'EMAIL_NOT_VERIFIED';

  constructor() {
    super('Verify your email address before using this feature.');
  }
}

export class ScanCancelledException extends ConflictException implements HasErrorCode {
  readonly code = 'SCAN_CANCELLED';

  constructor() {
    super('The scan was cancelled before it started. Start it again if you still want it.');
  }
}
