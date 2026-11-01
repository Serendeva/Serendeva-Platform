import { startOfDayInTimeZone, startOfNextDayInTimeZone } from '../../calendar/utils/day-bounds';

export interface EventSpan {
  readonly startAt: Date;
  readonly endAt: Date | null;
  /** IANA zone the event's days are read in; an event without one is read in UTC. */
  readonly timezone: string | null;
}

/**
 * Whether calendar day `date` (`YYYY-MM-DD`) is one of the event's days, read in the event's own zone.
 *
 * An event with a real span ends exclusively -- one that ends exactly at midnight does not touch the
 * next day, which is also how Google stores an all-day event (the midnight after its last day). An
 * event with no end, or an end that is not after its start, is a single moment and covers the day it
 * starts on (an all-day event made in the app is the local midnight that starts its day).
 */
export function isDateWithinEvent(date: string, event: EventSpan): boolean {
  const timeZone = event.timezone ?? 'UTC';
  const dayStart = startOfDayInTimeZone(date, timeZone);
  const nextDayStart = startOfNextDayInTimeZone(date, timeZone);
  const { startAt, endAt } = event;

  if (endAt === null || endAt <= startAt) return startAt >= dayStart && startAt < nextDayStart;
  return startAt < nextDayStart && endAt > dayStart;
}
