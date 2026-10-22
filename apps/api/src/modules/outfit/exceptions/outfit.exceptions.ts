import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

/** Missing and not-owned are indistinguishable on purpose (no resource enumeration). */
export class OutfitNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'OUTFIT_NOT_FOUND';

  constructor() {
    super("Outfit doesn't exist or not owned.");
  }
}

/** A garment still uploading/processing (or failed) has no category or image to build an outfit from. */
export class GarmentNotReadyException extends ConflictException implements HasErrorCode {
  readonly code = 'GARMENT_NOT_READY';

  constructor() {
    super('Every garment in an outfit must be fully processed first.');
  }
}

export class OutfitLimitExceededException extends BadRequestException implements HasErrorCode {
  readonly code = 'OUTFIT_LIMIT_EXCEEDED';

  constructor() {
    super('Maximum outfit count (500) reached.');
  }
}

/** The user has used up the day's outfit-recommendation runs (OPERATIONS_AND_RELIABILITY.md). */
export class RecommendationQuotaExceededException extends HttpException implements HasErrorCode {
  readonly code = 'RATE_LIMIT_EXCEEDED';

  constructor() {
    super(
      'Daily outfit suggestion limit reached. Try again tomorrow.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
