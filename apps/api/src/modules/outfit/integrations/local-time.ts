/** First and last local hour (inclusive of the first) counted as daytime when no symbol says so. */
export const DAY_STARTS_HOUR = 6;
export const DAY_ENDS_HOUR = 18;

const HOUR_MS = 60 * 60 * 1000;

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The IANA zone when it is usable, otherwise null (an event's `timezone` is free text from sync). */
function usableTimeZone(timeZone: string | null): string | null {
  return timeZone !== null && timeZone !== '' && isValidTimeZone(timeZone) ? timeZone : null;
}

/**
 * Calendar date (`YYYY-MM-DD`) of `at` in the event's own zone, so a 23:30 event in Colombo is not
 * dated the day before. With no usable zone it is the UTC date, the same "day" the daily run uses.
 */
export function localDate(at: Date, timeZone: string | null): string {
  const zone = usableTimeZone(timeZone);
  if (zone === null) return at.toISOString().slice(0, 10);
  // The `en-CA` locale prints a date as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/**
 * Local hour (0-23) at `longitude` for the instant `at`. The event's zone is used when it has one;
 * otherwise mean solar time (15 degrees of longitude per hour), which is close enough to tell day from night.
 */
export function localHour(at: Date, timeZone: string | null, longitude: number): number {
  const zone = usableTimeZone(timeZone);
  if (zone !== null) {
    const hour = new Intl.DateTimeFormat('en', {
      timeZone: zone,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(at);
    return Number.parseInt(hour, 10);
  }
  const solarMs = at.getTime() + Math.round(longitude / 15) * HOUR_MS;
  return new Date(solarMs).getUTCHours();
}

/** Daytime between `DAY_STARTS_HOUR` (included) and `DAY_ENDS_HOUR` (excluded), local time. */
export function isDaytimeHour(hour: number): boolean {
  return hour >= DAY_STARTS_HOUR && hour < DAY_ENDS_HOUR;
}
