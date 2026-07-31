import { BadRequestException } from '@nestjs/common';
import type { HasErrorCode } from '../../common/exceptions/has-error-code.interface';

export class FileTooLargeException extends BadRequestException implements HasErrorCode {
  readonly code = 'FILE_TOO_LARGE';

  constructor() {
    super('Upload exceeds the maximum allowed size of 10MB.');
  }
}

export class InvalidFileTypeException extends BadRequestException implements HasErrorCode {
  readonly code = 'FILE_INVALID_TYPE';

  constructor(reason: string) {
    super(`Unsupported or invalid image file: ${reason}.`);
  }
}
