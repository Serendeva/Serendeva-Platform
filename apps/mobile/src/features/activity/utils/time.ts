const LOCALE = 'en-GB';
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** A moment that cannot be read counts as "now": a row is never lost for a bad date. */
function momentOf(iso: string, now: number): number {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? now : time;
}

/**
 * When something happened, as it is written on a row: "Today 14:05", "Yesterday" or "12 Oct" (jobs
 * are pruned nightly, so never a year old). A moment ahead of `now` (a phone clock that runs
 * behind the server's) reads as now.
 */
export function whenLabel(iso: string, now: number): string {
  const time = Math.min(momentOf(iso, now), now);
  const date = new Date(time);
  const today = startOfDay(new Date(now));
  const day = startOfDay(date);
  if (day.getTime() === today.getTime()) {
    const clock = date.toLocaleTimeString(LOCALE, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    return `Today ${clock}`;
  }
  const yesterday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - 1,
  );
  if (day.getTime() === yesterday.getTime()) return 'Yesterday';
  return date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
}

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

/** How long ago, for a screen reader ("2 hours ago"); the visible clock time reads badly aloud. */
export function spokenAge(iso: string, now: number): string {
  const elapsed = Math.max(0, now - momentOf(iso, now));
  if (elapsed < MINUTE_MS) return 'just now';
  if (elapsed < HOUR_MS)
    return plural(Math.floor(elapsed / MINUTE_MS), 'minute');
  if (elapsed < DAY_MS) return plural(Math.floor(elapsed / HOUR_MS), 'hour');
  return plural(Math.floor(elapsed / DAY_MS), 'day');
}
