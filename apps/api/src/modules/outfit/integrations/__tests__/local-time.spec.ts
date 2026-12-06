import { describe, expect, it } from 'vitest';
import { isDaytimeHour, localDate, localHour } from '../local-time';

describe('localDate', () => {
  const lateUtc = new Date('2026-12-07T20:00:00.000Z');

  it("is the date in the event's own zone", () => {
    expect(localDate(lateUtc, 'Asia/Colombo')).toBe('2026-12-08'); // UTC+5:30
    expect(localDate(lateUtc, 'America/Los_Angeles')).toBe('2026-12-07'); // UTC-8
  });

  it('falls back to the UTC date for a missing or unusable zone', () => {
    expect(localDate(lateUtc, null)).toBe('2026-12-07');
    expect(localDate(lateUtc, '')).toBe('2026-12-07');
    expect(localDate(lateUtc, 'Not/AZone')).toBe('2026-12-07');
  });
});

describe('localHour', () => {
  const at = new Date('2026-12-07T20:00:00.000Z');

  it("is the hour in the event's own zone, midnight as 0", () => {
    expect(localHour(at, 'Asia/Colombo', 79.86)).toBe(1);
    expect(localHour(new Date('2026-12-07T18:30:00.000Z'), 'Asia/Colombo', 79.86)).toBe(0);
  });

  it('uses mean solar time from the longitude when there is no usable zone', () => {
    expect(localHour(at, null, 79.86)).toBe(1); // 20:00 UTC + 5 h (79.86 / 15 rounds to 5)
    expect(localHour(at, 'Not/AZone', -120)).toBe(12); // 20:00 UTC - 8 h
  });
});

describe('isDaytimeHour', () => {
  it('counts 06:00 up to, but not including, 18:00 as day', () => {
    expect(isDaytimeHour(5)).toBe(false);
    expect(isDaytimeHour(6)).toBe(true);
    expect(isDaytimeHour(17)).toBe(true);
    expect(isDaytimeHour(18)).toBe(false);
  });
});
