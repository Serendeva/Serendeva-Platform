import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import type { HasErrorCode } from '../../common/exceptions/has-error-code.interface';

/** 413, matching what the upload middleware (multer) answers for the same limit. */
export class FileTooLargeException extends PayloadTooLargeException implements HasErrorCode {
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
