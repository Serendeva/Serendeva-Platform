import {
  spokenAge,
  whenLabel,
} from '../../../../src/features/activity/utils/time';

// Instants are built from local parts, so these hold on a machine in any time zone.
const at = (month: number, day: number, hour = 12, minute = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute);
const NOW = at(10, 25, 15, 0).getTime();

describe('whenLabel', () => {
  it('says "Today" with the clock for something earlier today', () => {
    expect(whenLabel(at(10, 25, 14, 5).toISOString(), NOW)).toBe('Today 14:05');
    expect(whenLabel(at(10, 25, 0, 5).toISOString(), NOW)).toBe('Today 00:05');
  });

  it('says "Yesterday" for the day before, even a few minutes after midnight', () => {
    expect(whenLabel(at(10, 24, 23, 59).toISOString(), NOW)).toBe('Yesterday');
    expect(whenLabel(at(10, 24, 0, 1).toISOString(), NOW)).toBe('Yesterday');
  });

  it('gives the date for anything older', () => {
    expect(whenLabel(at(10, 12).toISOString(), NOW)).toBe('12 Oct');
  });
});

describe('spokenAge', () => {
  const ago = (ms: number) => new Date(NOW - ms).toISOString();
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;

  it('is "just now" under a minute, and for a time in the future', () => {
    expect(spokenAge(ago(20_000), NOW)).toBe('just now');
    expect(spokenAge(ago(-5 * MINUTE), NOW)).toBe('just now');
  });

  it('counts minutes, hours and days, singular and plural', () => {
    expect(spokenAge(ago(MINUTE), NOW)).toBe('1 minute ago');
    expect(spokenAge(ago(45 * MINUTE), NOW)).toBe('45 minutes ago');
    expect(spokenAge(ago(HOUR), NOW)).toBe('1 hour ago');
    expect(spokenAge(ago(2 * HOUR + 30 * MINUTE), NOW)).toBe('2 hours ago');
    expect(spokenAge(ago(24 * HOUR), NOW)).toBe('1 day ago');
    expect(spokenAge(ago(3 * 24 * HOUR), NOW)).toBe('3 days ago');
  });
});
