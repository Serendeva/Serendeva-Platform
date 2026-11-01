import type { CalendarEvent } from '../../domain/entities/CalendarEvent';

/** How many days the calendar looks ahead, today included. */
export const DAYS_SHOWN = 35;

const DAY_MS = 24 * 60 * 60 * 1000;
/** An event is never drawn across more days than the strip holds. */
const MAX_EVENT_DAYS = DAYS_SHOWN;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** The local calendar day as `YYYY-MM-DD`. */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Midnight at the start of the local day, `days` days from `from`. */
export function addDays(from: Date, days: number): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
}

/** The days the calendar shows, starting with the day of `today`. */
export function upcomingDays(today: Date): readonly Date[] {
  return Array.from({ length: DAYS_SHOWN }, (_, index) =>
    addDays(today, index),
  );
}

/** Every local day the event touches. An end at exactly midnight belongs to the day before. */
export function eventDayKeys(event: CalendarEvent): readonly string[] {
  const first = new Date(
    event.startsAt.getFullYear(),
    event.startsAt.getMonth(),
    event.startsAt.getDate(),
  );
  const lastMoment =
    event.endsAt !== null && event.endsAt > event.startsAt
      ? new Date(event.endsAt.getTime() - 1)
      : event.startsAt;
  const keys: string[] = [];
  for (
    let day = first;
    day <= lastMoment && keys.length < MAX_EVENT_DAYS;
    day = addDays(day, 1)
  ) {
    keys.push(dayKey(day));
  }
  return keys;
}

/** The events of each day, in the order the API sent them (soonest first). */
export function groupByDay(
  events: readonly CalendarEvent[],
): ReadonlyMap<string, readonly CalendarEvent[]> {
  const days = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    for (const key of eventDayKeys(event)) {
      days.set(key, [...(days.get(key) ?? []), event]);
    }
  }
  return days;
}

const LOCALE = 'en-GB';

export function weekdayShort(date: Date): string {
  return date.toLocaleDateString(LOCALE, { weekday: 'short' });
}

export function monthAndYear(date: Date): string {
  return date.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });
}

/** "Today", "Tomorrow", or "Friday 14 November". */
export function dayHeading(date: Date, today: Date): string {
  const days = Math.round(
    (addDays(date, 0).getTime() - addDays(today, 0).getTime()) / DAY_MS,
  );
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return date.toLocaleDateString(LOCALE, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function clock(date: Date): string {
  return date.toLocaleTimeString(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** "All day", "09:00 to 10:30", or "09:00" for an event with no end. */
export function eventTimes(event: CalendarEvent): string {
  if (event.isAllDay) return 'All day';
  return event.endsAt === null
    ? clock(event.startsAt)
    : `${clock(event.startsAt)} to ${clock(event.endsAt)}`;
}

/** The local date a `YYYY-MM-DD` key names, at midnight. */
export function parseDayKey(key: string): Date {
  const [year = 0, month = 1, day = 1] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** The device's IANA time zone, so the API reads the requested days the way the person lives them. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
