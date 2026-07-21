import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class EmailAlreadyRegisteredException extends ConflictException implements HasErrorCode {
  readonly code = 'USER_EMAIL_EXISTS';

  constructor() {
    super('An account with this email already exists.');
  }
}

export class InvalidCredentialsException extends UnauthorizedException implements HasErrorCode {
  readonly code = 'AUTH_INVALID_CREDENTIALS';

  constructor() {
    super('Invalid email or password.');
  }
}

export class InvalidRefreshTokenException extends UnauthorizedException implements HasErrorCode {
  readonly code = 'AUTH_REFRESH_TOKEN_INVALID';

  constructor() {
    super('Refresh token is invalid or expired.');
  }
}

export class InvalidGoogleTokenException extends UnauthorizedException implements HasErrorCode {
  readonly code = 'AUTH_GOOGLE_TOKEN_INVALID';

  constructor() {
    super('Google sign-in failed: invalid or unverified token.');
  }
}
