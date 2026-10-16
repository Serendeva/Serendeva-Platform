const DAY_MS = 24 * 60 * 60 * 1000;

/** Offset (ms) of `timeZone` from UTC at the given instant, e.g. +19_800_000 for Asia/Colombo. */
function timeZoneOffsetMs(instantMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));

  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);

  const wallClockAsUtc = Date.UTC(
    read('year'),
    read('month') - 1,
    read('day'),
    read('hour'),
    read('minute'),
    read('second'),
  );
  return wallClockAsUtc - Math.floor(instantMs / 1000) * 1000;
}

/** The UTC instant at which calendar day `date` (YYYY-MM-DD) begins in `timeZone`. */
export function startOfDayInTimeZone(date: string, timeZone: string): Date {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const utcMidnight = Date.UTC(year, month - 1, day);

  const offset = timeZoneOffsetMs(utcMidnight, timeZone);
  let instant = utcMidnight - offset;
  // The offset at local midnight can differ from the offset at UTC midnight when a DST
  // transition falls between the two -- re-evaluate once at the candidate instant.
  const corrected = timeZoneOffsetMs(instant, timeZone);
  if (corrected !== offset) instant = utcMidnight - corrected;

  return new Date(instant);
}

/** Start of the calendar day AFTER `date` in `timeZone` -- an exclusive upper bound for "through `date`". */
export function startOfNextDayInTimeZone(date: string, timeZone: string): Date {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day) + DAY_MS);
  return startOfDayInTimeZone(next.toISOString().slice(0, 10), timeZone);
}
