import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class GarmentNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'GARMENT_NOT_FOUND';

  constructor() {
    super("Garment doesn't exist or not owned.");
  }
}

export class GarmentLimitExceededException extends BadRequestException implements HasErrorCode {
  readonly code = 'GARMENT_LIMIT_EXCEEDED';

  constructor() {
    super('Maximum garment count (500) reached.');
  }
}
