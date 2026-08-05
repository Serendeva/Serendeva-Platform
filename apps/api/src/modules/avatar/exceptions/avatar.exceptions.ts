import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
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
