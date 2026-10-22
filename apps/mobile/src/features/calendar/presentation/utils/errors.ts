import { describeApiError } from '../../../../core/api/errors';

export function describeCalendarError(err: unknown): string {
  return describeApiError(err, {
    CALENDAR_EVENT_NOT_FOUND: 'That event is no longer there.',
  });
}
