import { ConflictException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class ExportAlreadyRunningException extends ConflictException implements HasErrorCode {
  readonly code = 'EXPORT_ALREADY_RUNNING';

  constructor() {
    super('An export of your data is already being prepared.');
  }
}

/** Same code and status as the daily suggestion quota (`RecommendationQuotaExceededException`). */
export class ExportQuotaExceededException extends HttpException implements HasErrorCode {
  readonly code = 'RATE_LIMIT_EXCEEDED';

  constructor() {
    super('Daily data export limit reached. Try again tomorrow.', HttpStatus.TOO_MANY_REQUESTS);
  }
}

export class ExportNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'EXPORT_NOT_FOUND';

  constructor() {
    super('You have not requested an export of your data yet.');
  }
}
