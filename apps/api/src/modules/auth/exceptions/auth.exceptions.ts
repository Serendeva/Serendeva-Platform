import {
  BadRequestException,
  HttpException,
  HttpStatus,
  ForbiddenException,
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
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

/**
 * Sign-in refused for an account an operator suspended, or one switched off without a deletion request
 * (#310). Only raised after the credentials (password or Google token) have been checked, so it tells
 * nothing to someone who does not already hold them.
 */
export class AccountSuspendedException extends ForbiddenException implements HasErrorCode {
  readonly code = 'ACCOUNT_SUSPENDED';

  constructor() {
    super('This account is suspended.');
  }
}

export class InvalidVerificationTokenException
  extends UnauthorizedException
  implements HasErrorCode
{
  readonly code = 'AUTH_VERIFICATION_TOKEN_INVALID';

  constructor() {
    super('Verification token is invalid or expired.');
  }
}

export class InvalidPasswordResetTokenException
  extends UnauthorizedException
  implements HasErrorCode
{
  readonly code = 'AUTH_RESET_TOKEN_INVALID';

  constructor() {
    super('Password reset token is invalid or expired.');
  }
}

/** A password change whose new password is the current one: nothing would change, so say so instead of ending every session for nothing. */
export class PasswordUnchangedException extends BadRequestException implements HasErrorCode {
  readonly code = 'PASSWORD_UNCHANGED';

  constructor() {
    super('The new password must be different from the current one.');
  }
}

/**
 * A sensitive action asked for the password (or Google sign-in) again and it did not check out. A 403,
 * not a 401: the access token is fine, and a 401 makes the app try to refresh or log the user out.
 */
export class ReauthenticationFailedException extends ForbiddenException implements HasErrorCode {
  readonly code = 'REAUTH_FAILED';

  constructor() {
    super('Could not confirm your identity.');
  }
}

/**
 * Too many wrong confirmations: wait before trying again. Unlike login, the caller is already signed
 * in, so saying so reveals nothing and spares them from reading a wrong-password error for a correct one.
 */
export class ReauthBackoffException extends HttpException implements HasErrorCode {
  readonly code = 'REAUTH_RATE_LIMITED';

  constructor() {
    super(
      'Too many failed confirmations. Wait a moment and try again.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** The mail provider did not take the message. The user asked for it explicitly, so they are told to try again instead of waiting for nothing. */
export class EmailDeliveryFailedException
  extends ServiceUnavailableException
  implements HasErrorCode
{
  readonly code = 'EMAIL_DELIVERY_FAILED';

  constructor() {
    super('The email could not be sent right now. Please try again in a few minutes.');
  }
}

/** A new password is on the short list of commonly used ones (`password-policy.ts`). The password is never echoed. */
export class PasswordTooCommonException extends BadRequestException implements HasErrorCode {
  readonly code = 'PASSWORD_TOO_COMMON';

  constructor() {
    super('This password is too easy to guess. Choose a different one.');
  }
}
