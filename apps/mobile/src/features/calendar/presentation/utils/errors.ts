import { describeApiError, isApiError } from '../../../../core/api/errors';

/**
 * Changing a plan takes the old outfit off and plans the new one. This is what is thrown when the
 * second step failed: `cause` is why, and `isRestored` says whether the old outfit is back.
 */
export class ChangePlanError extends Error {
  constructor(
    readonly cause: unknown,
    readonly isRestored: boolean,
  ) {
    super('The outfit could not be changed.');
    this.name = 'ChangePlanError';
  }
}

/** The day planner's words: the day, not an event, already has an outfit. */
export function describeDayPlanError(err: unknown): string {
  const cause = err instanceof ChangePlanError ? err.cause : err;
  if (isApiError(cause, 'SCHEDULE_SLOT_TAKEN')) {
    const taken =
      'Another outfit is already planned for this day. Use Change to swap it.';
    return err instanceof ChangePlanError && !err.isRestored
      ? `${taken} The previous one was taken off.`
      : taken;
  }
  return describeCalendarError(err);
}

export function describeCalendarError(err: unknown): string {
  if (err instanceof ChangePlanError) {
    return err.isRestored
      ? 'Couldn’t plan that outfit. Your previous outfit is still planned.'
      : 'Couldn’t plan that outfit, and the previous one was taken off. Try again.';
  }
  return describeApiError(err, {
    CALENDAR_EVENT_NOT_FOUND: 'That event is no longer there.',
    CALENDAR_EVENT_READ_ONLY:
      'This event comes from Google Calendar. Change it there.',
    CALENDAR_SYNC_FAILED: 'Google didn’t answer. Try again in a moment.',
    SERVICE_UNAVAILABLE: 'Google Calendar isn’t available right now.',
    SCHEDULE_SLOT_TAKEN:
      'Another outfit is already planned for this. Use Change to swap it.',
    SCHEDULE_DATE_OUTSIDE_EVENT:
      'That day isn’t part of this event any more. Pull to refresh your calendar and try again.',
    SCHEDULE_LIMIT_EXCEEDED:
      'You’ve planned as many outfits as we can keep. Remove one that’s coming up to plan another.',
    OUTFIT_NOT_FOUND: 'That outfit is no longer there.',
  });
}
