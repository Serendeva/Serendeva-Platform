import { DAYS_SHOWN } from './dates';

/** The part of an event that decides its days. */
interface EventSpan {
  readonly startsAt: Date;
  /** Null for an event with no end. */
  readonly endsAt: Date | null;
  /** The IANA zone the event is lived in; null is read as UTC, as the API does. */
  readonly timeZone: string | null;
}

const FALLBACK_ZONE = 'UTC';
const DAY_PARTS = ['year', 'month', 'day'] as const;

const formatters = new Map<string, Intl.DateTimeFormat>();

/** A formatter for `timeZone`, or UTC's when the runtime does not know that zone. */
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatters.get(timeZone);
  if (cached) return cached;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return formatterFor(FALLBACK_ZONE);
  }
  formatters.set(timeZone, formatter);
  return formatter;
}

/** The calendar day an instant falls on in `timeZone`, `YYYY-MM-DD`. */
function zoneDayKey(instant: Date, timeZone: string): string {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const [year, month, day] = DAY_PARTS.map(
    type => parts.find(part => part.type === type)?.value ?? '',
  );
  return `${year}-${month}-${day}`;
}

/** The next calendar day of a `YYYY-MM-DD` key. Date arithmetic in UTC, so a DST change cannot skip or repeat a day. */
function nextDayKey(key: string): string {
  const [year = 0, month = 1, day = 1] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1))
    .toISOString()
    .slice(0, 10);
}

/**
 * Every day the event touches, read in the event's own zone (`YYYY-MM-DD`): the days `POST /schedule`
 * accepts for it. An end at exactly midnight belongs to the day before. With `from`, days before it
 * are left out (an event already under way), and at most 35 days are listed from there.
 */
export function eventDaysInZone(
  event: EventSpan,
  from?: string,
): readonly string[] {
  const zone = event.timeZone ?? FALLBACK_ZONE;
  const lastMoment =
    event.endsAt !== null && event.endsAt > event.startsAt
      ? new Date(event.endsAt.getTime() - 1)
      : event.startsAt;
  const last = zoneDayKey(lastMoment, zone);
  const first = zoneDayKey(event.startsAt, zone);
  const days: string[] = [];
  for (
    let day = from !== undefined && from > first ? from : first;
    day <= last && days.length < DAYS_SHOWN;
    day = nextDayKey(day)
  ) {
    days.push(day);
  }
  return days;
}

/**
 * The date to plan an outfit on: the day being looked at if it is one of the event's days,
 * otherwise the event's first day (from `from` on, for one already under way).
 */
export function dateToPlan(
  event: EventSpan,
  selectedDay: string,
  from?: string,
): string {
  const days = eventDaysInZone(event, from);
  return days.includes(selectedDay) ? selectedDay : (days[0] ?? selectedDay);
}
