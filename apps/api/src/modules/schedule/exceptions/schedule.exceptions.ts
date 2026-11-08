import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { MAX_FUTURE_SCHEDULE_ENTRIES } from '@serendeva/types';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

/** Missing and not-owned are indistinguishable on purpose (no resource enumeration). */
export class ScheduleNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'SCHEDULE_NOT_FOUND';

  constructor() {
    super("Schedule entry doesn't exist or not owned.");
  }
}

/** The day has a general outfit already, or the event has its outfit (one outfit per slot). */
export class ScheduleSlotTakenException extends ConflictException implements HasErrorCode {
  readonly code = 'SCHEDULE_SLOT_TAKEN';

  constructor() {
    super(
      'Another outfit is already planned for that day or event. Remove it first to plan a different one.',
    );
  }
}

export class ScheduleDateOutsideEventException extends BadRequestException implements HasErrorCode {
  readonly code = 'SCHEDULE_DATE_OUTSIDE_EVENT';

  constructor() {
    super("The date is not one of the event's days.");
  }
}

export class ScheduleLimitExceededException extends ConflictException implements HasErrorCode {
  readonly code = 'SCHEDULE_LIMIT_EXCEEDED';

  constructor() {
    super(
      `Maximum number of upcoming planned outfits (${MAX_FUTURE_SCHEDULE_ENTRIES}) reached. Remove some first.`,
    );
  }
}
