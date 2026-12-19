import { BadRequestException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class AvatarNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'AVATAR_NOT_FOUND';

  constructor() {
    super("Avatar doesn't exist.");
  }
}

export class AvatarGenerationInProgressException extends HttpException implements HasErrorCode {
  readonly code = 'AVATAR_NOT_READY';

  constructor() {
    super('Avatar still processing.', HttpStatus.CONFLICT);
  }
}

/**
 * A photo avatar needs the person's height (contract 1.3.0): the worker scales the body from it, so a
 * request without one would reach the worker and fail late. Raised before anything is claimed or uploaded.
 */
export class AvatarHeightRequiredException extends BadRequestException implements HasErrorCode {
  readonly code = 'AVATAR_HEIGHT_REQUIRED';

  constructor() {
    super('Your height is needed to make an avatar from photos. Send heightCm (in centimetres).');
  }
}
