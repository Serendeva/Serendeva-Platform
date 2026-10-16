import { describe, expect, it } from 'vitest';
import { startOfDayInTimeZone, startOfNextDayInTimeZone } from '../utils/day-bounds';

describe('startOfDayInTimeZone', () => {
  it('is UTC midnight for UTC', () => {
    expect(startOfDayInTimeZone('2026-07-07', 'UTC').toISOString()).toBe(
      '2026-07-07T00:00:00.000Z',
    );
  });

  it('accounts for a positive half-hour offset (Asia/Colombo, UTC+5:30)', () => {
    expect(startOfDayInTimeZone('2026-07-07', 'Asia/Colombo').toISOString()).toBe(
      '2026-07-06T18:30:00.000Z',
    );
  });

  it('accounts for a negative offset with DST (America/New_York, UTC-4 in July)', () => {
    expect(startOfDayInTimeZone('2026-07-07', 'America/New_York').toISOString()).toBe(
      '2026-07-07T04:00:00.000Z',
    );
  });

  it('uses the standard-time offset outside DST (America/New_York, UTC-5 in January)', () => {
    expect(startOfDayInTimeZone('2026-01-15', 'America/New_York').toISOString()).toBe(
      '2026-01-15T05:00:00.000Z',
    );
  });

  it('is correct on the day DST starts (offset at midnight differs from later that day)', () => {
    // 2026-03-08: New York springs forward at 02:00 local. Midnight is still UTC-5.
    expect(startOfDayInTimeZone('2026-03-08', 'America/New_York').toISOString()).toBe(
      '2026-03-08T05:00:00.000Z',
    );
  });
});

describe('startOfNextDayInTimeZone', () => {
  it('is the following local midnight', () => {
    expect(startOfNextDayInTimeZone('2026-07-31', 'Asia/Colombo').toISOString()).toBe(
      '2026-07-31T18:30:00.000Z',
    );
  });

  it('spans 23 hours across the spring-forward day', () => {
    const start = startOfDayInTimeZone('2026-03-08', 'America/New_York');
    const next = startOfNextDayInTimeZone('2026-03-08', 'America/New_York');
    expect(next.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(next.getTime() - start.getTime()).toBe(23 * 60 * 60 * 1000);
  });

  it('rolls over month and year ends', () => {
    expect(startOfNextDayInTimeZone('2026-12-31', 'UTC').toISOString()).toBe(
      '2027-01-01T00:00:00.000Z',
    );
  });
});
