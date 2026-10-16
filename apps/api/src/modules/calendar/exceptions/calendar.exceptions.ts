import {
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class CalendarEventNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'CALENDAR_EVENT_NOT_FOUND';

  constructor() {
    super("Calendar event doesn't exist or not owned.");
  }
}

/** Google-synced events are owned by Google -- the next sync would overwrite or resurrect them. */
export class CalendarEventReadOnlyException extends ConflictException implements HasErrorCode {
  readonly code = 'CALENDAR_EVENT_READ_ONLY';

  constructor() {
    super(
      'This event is synced from Google Calendar. Change it in Google Calendar; only its occasion, dress code and venue details can be edited here.',
    );
  }
}

export class CalendarSyncFailedException extends HttpException implements HasErrorCode {
  readonly code = 'CALENDAR_SYNC_FAILED';

  constructor() {
    super(
      'Google Calendar sync is unavailable right now. Please try again.',
      HttpStatus.BAD_GATEWAY,
    );
  }
}

export class CalendarSyncNotConfiguredException extends ServiceUnavailableException {
  constructor() {
    super('Google Calendar sync is not configured on this server.');
  }
}
