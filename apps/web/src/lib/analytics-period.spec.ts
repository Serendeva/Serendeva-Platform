import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_FIRST_PERIOD,
  analyticsHref,
  periodFromQuery,
  periodLabel,
  periodOf,
  shiftPeriod,
} from './analytics-period';

describe('analytics period', () => {
  it('should take the month in UTC, as the API counts it', () => {
    expect(periodOf(new Date('2026-12-31T23:30:00-05:00'))).toBe('2027-01');
    expect(periodOf(new Date('2026-03-01T00:00:00Z'))).toBe('2026-03');
  });

  it('should keep a month from the URL only when the API would take it and it has begun', () => {
    expect(periodFromQuery('2026-11', '2026-12')).toBe('2026-11');
    expect(periodFromQuery('2026-12', '2026-12')).toBe('2026-12');
    for (const value of [null, '', '2026-13', '2026-1', 'december', '2027-01']) {
      expect(periodFromQuery(value, '2026-12')).toBe('2026-12');
    }
  });

  it('should start no earlier than the first month analytics can hold', () => {
    expect(ANALYTICS_FIRST_PERIOD).toBe('2026-01');
    expect(periodFromQuery('2026-01', '2026-12')).toBe('2026-01');
    // A two-digit year would also be read as 19xx by Date.UTC.
    for (const value of ['2025-12', '0050-03']) {
      expect(periodFromQuery(value, '2026-12')).toBe('2026-12');
    }
  });

  it('should step across a year end both ways', () => {
    expect(shiftPeriod('2027-01', -1)).toBe('2026-12');
    expect(shiftPeriod('2026-12', 1)).toBe('2027-01');
    expect(shiftPeriod('2026-06', -12)).toBe('2025-06');
  });

  it('should name the month in words', () => {
    expect(periodLabel('2026-12')).toBe('December 2026');
  });

  it('should leave the latest month out of the URL', () => {
    expect(analyticsHref('2026-12', '2026-12')).toBe('/analytics');
    expect(analyticsHref('2026-11', '2026-12')).toBe('/analytics?period=2026-11');
  });
});
