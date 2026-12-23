import type { CalendarEvent } from '../../../src/features/calendar/domain/entities/CalendarEvent';
import {
  dayHeading,
  dayKey,
  eventDayKeys,
  eventTimes,
  groupByDay,
  upcomingDays,
} from '../../../src/features/calendar/presentation/utils/dates';

function event(fields: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: 'evt',
    title: 'Event',
    startsAt: new Date(2026, 10, 3, 9),
    endsAt: null,
    isAllDay: false,
    location: null,
    hasPlace: false,
    occasion: null,
    dressCode: null,
    isFromGoogle: false,
    timeZone: null,
    ...fields,
  };
}

describe('calendar dates', () => {
  it('names a local day with zero-padded parts', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('lists consecutive days from today, across a month end', () => {
    const days = upcomingDays(new Date(2026, 9, 30));
    expect(days).toHaveLength(35);
    expect(days.slice(0, 4).map(dayKey)).toEqual([
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ]);
  });

  describe('which days an event touches', () => {
    it('is one day for an event with no end', () => {
      expect(eventDayKeys(event({}))).toEqual(['2026-11-03']);
    });

    it('is one day for a timed event within the day', () => {
      expect(
        eventDayKeys(event({ endsAt: new Date(2026, 10, 3, 17) })),
      ).toEqual(['2026-11-03']);
    });

    it('does not spill into the next day when the end is exactly midnight', () => {
      expect(
        eventDayKeys(
          event({
            startsAt: new Date(2026, 10, 3, 0),
            endsAt: new Date(2026, 10, 4, 0),
            isAllDay: true,
          }),
        ),
      ).toEqual(['2026-11-03']);
    });

    it('covers every day of a trip', () => {
      expect(
        eventDayKeys(
          event({
            startsAt: new Date(2026, 10, 3, 18),
            endsAt: new Date(2026, 10, 5, 10),
          }),
        ),
      ).toEqual(['2026-11-03', '2026-11-04', '2026-11-05']);
    });
  });

  it('groups events by day in the order they came', () => {
    const first = event({ id: 'a', startsAt: new Date(2026, 10, 3, 8) });
    const second = event({ id: 'b', startsAt: new Date(2026, 10, 3, 19) });
    const next = event({ id: 'c', startsAt: new Date(2026, 10, 4, 9) });

    const grouped = groupByDay([first, second, next]);

    expect(grouped.get('2026-11-03')).toEqual([first, second]);
    expect(grouped.get('2026-11-04')).toEqual([next]);
    expect(grouped.get('2026-11-05')).toBeUndefined();
  });

  it('words the day relative to today, then in full', () => {
    const today = new Date(2026, 10, 3, 15);
    expect(dayHeading(new Date(2026, 10, 3), today)).toBe('Today');
    expect(dayHeading(new Date(2026, 10, 4), today)).toBe('Tomorrow');
    expect(dayHeading(new Date(2026, 10, 7), today)).toBe(
      'Saturday 7 November',
    );
  });

  it('writes event times on a 24-hour clock, or "All day"', () => {
    expect(
      eventTimes(
        event({
          startsAt: new Date(2026, 10, 3, 9),
          endsAt: new Date(2026, 10, 3, 17, 30),
        }),
      ),
    ).toBe('09:00 to 17:30');
    expect(eventTimes(event({ startsAt: new Date(2026, 10, 3, 19, 30) }))).toBe(
      '19:30',
    );
    expect(eventTimes(event({ isAllDay: true }))).toBe('All day');
  });
});
