import { describe, expect, it } from 'vitest';
import { isDateWithinEvent } from '../utils/event-days';

const at = (iso: string): Date => new Date(iso);

describe('isDateWithinEvent', () => {
  it('covers only the start day of an event with no end', () => {
    const event = { startAt: at('2026-11-08T10:00:00Z'), endAt: null, timezone: 'UTC' };
    expect(isDateWithinEvent('2026-11-08', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-07', event)).toBe(false);
    expect(isDateWithinEvent('2026-11-09', event)).toBe(false);
  });

  it('reads the days in the event zone, not in UTC (Colombo is UTC+5:30)', () => {
    // 20:00Z on the 8th is 01:30 on the 9th in Colombo.
    const event = { startAt: at('2026-11-08T20:00:00Z'), endAt: null, timezone: 'Asia/Colombo' };
    expect(isDateWithinEvent('2026-11-09', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-08', event)).toBe(false);
  });

  it('keeps an event that ends just before local midnight on its own day', () => {
    // 23:30-23:59 local on the 8th is 18:00Z-18:29Z: still the 8th in Colombo, already the 8th in UTC.
    const event = {
      startAt: at('2026-11-08T18:00:00Z'),
      endAt: at('2026-11-08T18:29:00Z'),
      timezone: 'Asia/Colombo',
    };
    expect(isDateWithinEvent('2026-11-08', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-09', event)).toBe(false);
  });

  it('covers both days of an event that runs across local midnight', () => {
    // 23:30 local on the 8th to 00:30 local on the 9th.
    const event = {
      startAt: at('2026-11-08T18:00:00Z'),
      endAt: at('2026-11-08T19:00:00Z'),
      timezone: 'Asia/Colombo',
    };
    expect(isDateWithinEvent('2026-11-08', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-09', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-10', event)).toBe(false);
  });

  it('covers every day of a multi-day event, and neither neighbour', () => {
    const event = {
      startAt: at('2026-11-08T10:00:00Z'),
      endAt: at('2026-11-10T16:00:00Z'),
      timezone: 'UTC',
    };
    for (const day of ['2026-11-08', '2026-11-09', '2026-11-10']) {
      expect(isDateWithinEvent(day, event)).toBe(true);
    }
    expect(isDateWithinEvent('2026-11-07', event)).toBe(false);
    expect(isDateWithinEvent('2026-11-11', event)).toBe(false);
  });

  it('does not spill into the next day when the event ends exactly at midnight', () => {
    const event = {
      startAt: at('2026-11-08T20:00:00Z'),
      endAt: at('2026-11-09T00:00:00Z'),
      timezone: 'UTC',
    };
    expect(isDateWithinEvent('2026-11-08', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-09', event)).toBe(false);
  });

  it('treats an all-day event from Google (UTC midnights, end exclusive) as exactly its days', () => {
    const event = {
      startAt: at('2026-11-08T00:00:00Z'),
      endAt: at('2026-11-10T00:00:00Z'),
      timezone: 'UTC',
    };
    expect(isDateWithinEvent('2026-11-07', event)).toBe(false);
    expect(isDateWithinEvent('2026-11-08', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-09', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-10', event)).toBe(false);
  });

  it('treats an all-day event from the app (local midnight, no end) as its one local day', () => {
    // The 8th starts at 18:30Z on the 7th in Colombo.
    const event = { startAt: at('2026-11-07T18:30:00Z'), endAt: null, timezone: 'Asia/Colombo' };
    expect(isDateWithinEvent('2026-11-08', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-07', event)).toBe(false);
    expect(isDateWithinEvent('2026-11-09', event)).toBe(false);
  });

  it('treats an end equal to the start as a single moment', () => {
    const event = {
      startAt: at('2026-11-08T10:00:00Z'),
      endAt: at('2026-11-08T10:00:00Z'),
      timezone: 'UTC',
    };
    expect(isDateWithinEvent('2026-11-08', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-09', event)).toBe(false);
  });

  it('reads an event with no zone in UTC', () => {
    const event = { startAt: at('2026-11-08T23:30:00Z'), endAt: null, timezone: null };
    expect(isDateWithinEvent('2026-11-08', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-09', event)).toBe(false);
  });

  it('follows the zone offset across daylight saving (New York, UTC-4 then UTC-5)', () => {
    // 2026-11-01 is the day clocks go back: 03:30Z on the 1st is 23:30 on Oct 31 (UTC-4).
    const event = {
      startAt: at('2026-11-01T03:30:00Z'),
      endAt: null,
      timezone: 'America/New_York',
    };
    expect(isDateWithinEvent('2026-10-31', event)).toBe(true);
    expect(isDateWithinEvent('2026-11-01', event)).toBe(false);
  });
});
