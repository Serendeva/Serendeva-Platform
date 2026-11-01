import {
  dateToPlan,
  eventDaysInZone,
} from '../../../src/features/calendar/presentation/utils/eventDays';

/** The days of an event at fixed instants, so no result depends on the machine's zone. */
function days(
  start: string,
  end: string | null,
  timeZone: string | null,
  from?: string,
) {
  return eventDaysInZone(
    {
      startsAt: new Date(start),
      endsAt: end === null ? null : new Date(end),
      timeZone,
    },
    from,
  );
}

describe('eventDaysInZone', () => {
  it.each([
    [
      'ahead of UTC (Asia/Colombo)',
      '2026-11-08T20:00:00Z',
      'Asia/Colombo',
      '2026-11-09',
    ],
    [
      'behind UTC (America/Los_Angeles)',
      '2026-11-08T03:00:00Z',
      'America/Los_Angeles',
      '2026-11-07',
    ],
    [
      'UTC+14 (Pacific/Kiritimati)',
      '2026-11-08T12:00:00Z',
      'Pacific/Kiritimati',
      '2026-11-09',
    ],
    [
      'UTC-11 (Pacific/Pago_Pago)',
      '2026-11-08T12:00:00Z',
      'Pacific/Pago_Pago',
      '2026-11-08',
    ],
    ['no zone, which is UTC', '2026-11-08T23:30:00Z', null, '2026-11-08'],
    [
      'a zone it does not know, as UTC',
      '2026-11-08T23:30:00Z',
      'Mars/Olympus',
      '2026-11-08',
    ],
  ])('reads the day of an event with no end: %s', (_name, start, zone, day) => {
    expect(days(start, null, zone)).toEqual([day]);
  });

  it.each([
    [
      'within a day',
      '2026-11-08T09:00:00Z',
      '2026-11-08T17:00:00Z',
      ['2026-11-08'],
    ],
    [
      'ending at midnight (all day)',
      '2026-11-08T00:00:00Z',
      '2026-11-09T00:00:00Z',
      ['2026-11-08'],
    ],
    [
      'ending with the start',
      '2026-11-08T10:00:00Z',
      '2026-11-08T10:00:00Z',
      ['2026-11-08'],
    ],
    [
      'ending before the start',
      '2026-11-08T10:00:00Z',
      '2026-11-01T10:00:00Z',
      ['2026-11-08'],
    ],
    [
      'over several days',
      '2026-11-08T10:00:00Z',
      '2026-11-10T09:00:00Z',
      ['2026-11-08', '2026-11-09', '2026-11-10'],
    ],
    [
      'across a month end',
      '2026-11-29T10:00:00Z',
      '2026-12-01T09:00:00Z',
      ['2026-11-29', '2026-11-30', '2026-12-01'],
    ],
  ])('lists the days of an event %s', (_name, start, end, expected) => {
    expect(days(start, end, null)).toEqual(expected);
  });

  it.each([
    [
      '25 hours, clocks back',
      '2026-10-24T23:30:00Z',
      '2026-10-27T00:30:00Z',
      ['2026-10-25', '2026-10-26', '2026-10-27'],
    ],
    [
      '23 hours, clocks forward',
      '2026-03-29T00:30:00Z',
      '2026-03-31T09:00:00Z',
      ['2026-03-29', '2026-03-30', '2026-03-31'],
    ],
  ])(
    'skips and repeats no day when Europe/London has a day of %s',
    (_name, start, end, expected) => {
      expect(days(start, end, 'Europe/London')).toEqual(expected);
    },
  );

  it('stops at 35 days', () => {
    const listed = days('2026-11-01T10:00:00Z', '2027-03-01T10:00:00Z', null);
    expect([listed.length, listed[0], listed[34]]).toEqual([
      35,
      '2026-11-01',
      '2026-12-05',
    ]);
  });
});

describe('an event already under way', () => {
  // Began 40 days before the first day wanted (2026-10-09) and runs 30 more.
  const began = '2026-08-30T10:00:00Z';
  const ends = '2026-11-08T09:00:00Z';

  it('lists from the first day wanted, not from the start', () => {
    const listed = days(began, ends, null, '2026-10-09');
    expect(listed[0]).toBe('2026-10-09');
    expect(listed.at(-1)).toBe('2026-11-08');
    expect(listed).toHaveLength(31);
  });

  it('caps the list from the first day wanted', () => {
    expect(
      days(began, '2027-06-01T09:00:00Z', null, '2026-10-09'),
    ).toHaveLength(35);
  });

  it('plans on the first day wanted when the day looked at is not one of them', () => {
    const event = {
      startsAt: new Date(began),
      endsAt: new Date(ends),
      timeZone: null,
    };
    expect(dateToPlan(event, '2026-09-20', '2026-10-09')).toBe('2026-10-09');
  });
});

describe('dateToPlan', () => {
  const event = {
    startsAt: new Date('2026-11-08T10:00:00Z'),
    endsAt: new Date('2026-11-10T09:00:00Z'),
    timeZone: null,
  };

  it('is the day being looked at when the event is on it, else the first day', () => {
    expect(dateToPlan(event, '2026-11-09')).toBe('2026-11-09');
    expect(dateToPlan(event, '2026-11-20')).toBe('2026-11-08');
  });
});
