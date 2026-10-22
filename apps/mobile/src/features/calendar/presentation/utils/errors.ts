import { describeApiError } from '../../../../core/api/errors';

export function describeCalendarError(err: unknown): string {
  return describeApiError(err, {
    CALENDAR_EVENT_NOT_FOUND: 'That event is no longer there.',
    CALENDAR_EVENT_READ_ONLY:
      'This event comes from Google Calendar. Change it there.',
    CALENDAR_SYNC_FAILED: 'Google didn’t answer. Try again in a moment.',
    SERVICE_UNAVAILABLE: 'Google Calendar isn’t available right now.',
  });
}
