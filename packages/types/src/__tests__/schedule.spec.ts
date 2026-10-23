import { describe, expect, it } from 'vitest';
import {
  MAX_SCHEDULE_RANGE_DAYS,
  createScheduleEntrySchema,
  listScheduleQuerySchema,
  scheduleDateSchema,
} from '../schedule';

describe('scheduleDateSchema', () => {
  it('accepts real calendar dates, including a leap day', () => {
    expect(scheduleDateSchema.safeParse('2026-10-23').success).toBe(true);
    expect(scheduleDateSchema.safeParse('2028-02-29').success).toBe(true);
  });

  it.each(['2026-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-01-00'])(
    'rejects %s, which is not a real date',
    (value) => {
      expect(scheduleDateSchema.safeParse(value).success).toBe(false);
    },
  );

  it.each([
    '2026-1-5',
    '26-10-23',
    '2026/10/23',
    '20261023',
    '2026-10-23T00:00:00Z',
    ' 2026-10-23',
    '2026-10-23 ',
    '',
  ])('rejects the format %j', (value) => {
    expect(scheduleDateSchema.safeParse(value).success).toBe(false);
  });

  it('rejects years the database date cannot hold faithfully', () => {
    expect(scheduleDateSchema.safeParse('0001-01-01').success).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(scheduleDateSchema.safeParse(20261023).success).toBe(false);
    expect(scheduleDateSchema.safeParse(null).success).toBe(false);
  });
});

describe('createScheduleEntrySchema', () => {
  const valid = { outfitId: 'outfit_1', date: '2026-10-23' };

  it('accepts the minimum, and every optional field', () => {
    expect(createScheduleEntrySchema.safeParse(valid).success).toBe(true);
    expect(
      createScheduleEntrySchema.safeParse({ ...valid, calendarEventId: 'evt_1', notes: 'Dinner' })
        .success,
    ).toBe(true);
  });

  it('treats a null event as "no event" (a general entry)', () => {
    const parsed = createScheduleEntrySchema.safeParse({ ...valid, calendarEventId: null });
    expect(parsed.success).toBe(true);
  });

  it('requires an outfit and a date', () => {
    expect(createScheduleEntrySchema.safeParse({ date: valid.date }).success).toBe(false);
    expect(createScheduleEntrySchema.safeParse({ outfitId: valid.outfitId }).success).toBe(false);
    expect(createScheduleEntrySchema.safeParse({ ...valid, outfitId: '' }).success).toBe(false);
  });

  it('rejects a bad date', () => {
    expect(createScheduleEntrySchema.safeParse({ ...valid, date: '2026-02-30' }).success).toBe(
      false,
    );
  });

  it('allows notes of exactly 500 characters and not 501', () => {
    expect(createScheduleEntrySchema.safeParse({ ...valid, notes: 'a'.repeat(500) }).success).toBe(
      true,
    );
    expect(createScheduleEntrySchema.safeParse({ ...valid, notes: 'a'.repeat(501) }).success).toBe(
      false,
    );
  });

  it('rejects blank notes (omit them instead)', () => {
    expect(createScheduleEntrySchema.safeParse({ ...valid, notes: '   ' }).success).toBe(false);
  });

  it('rejects unknown keys, so a client cannot set server-owned fields', () => {
    expect(createScheduleEntrySchema.safeParse({ ...valid, userId: 'someone' }).success).toBe(
      false,
    );
  });
});

describe('listScheduleQuerySchema', () => {
  it('requires from and to', () => {
    expect(listScheduleQuerySchema.safeParse({}).success).toBe(false);
    expect(listScheduleQuerySchema.safeParse({ from: '2026-10-01' }).success).toBe(false);
    expect(listScheduleQuerySchema.safeParse({ to: '2026-10-01' }).success).toBe(false);
  });

  it('defaults the page and accepts a one-day range', () => {
    const parsed = listScheduleQuerySchema.parse({ from: '2026-10-01', to: '2026-10-01' });
    expect(parsed).toEqual({ from: '2026-10-01', to: '2026-10-01', page: 1, pageSize: 20 });
  });

  it('rejects to before from', () => {
    expect(
      listScheduleQuerySchema.safeParse({ from: '2026-10-02', to: '2026-10-01' }).success,
    ).toBe(false);
  });

  it('counts the range inclusively: 92 days pass, 93 do not', () => {
    expect(MAX_SCHEDULE_RANGE_DAYS).toBe(92);
    // 2026-07-01 .. 2026-09-30 is 92 days inclusive (a calendar quarter at its longest).
    expect(
      listScheduleQuerySchema.safeParse({ from: '2026-07-01', to: '2026-09-30' }).success,
    ).toBe(true);
    expect(
      listScheduleQuerySchema.safeParse({ from: '2026-07-01', to: '2026-10-01' }).success,
    ).toBe(false);
  });

  it('measures the range in calendar days across a leap day', () => {
    expect(
      listScheduleQuerySchema.safeParse({ from: '2028-01-01', to: '2028-04-01' }).success,
    ).toBe(
      true, // 31 + 29 + 31 + 1 = 92
    );
    expect(
      listScheduleQuerySchema.safeParse({ from: '2028-01-01', to: '2028-04-02' }).success,
    ).toBe(false);
  });

  it('rejects bad dates, and page sizes over 100', () => {
    expect(
      listScheduleQuerySchema.safeParse({ from: '2026-02-30', to: '2026-03-02' }).success,
    ).toBe(false);
    expect(
      listScheduleQuerySchema.safeParse({ from: '2026-10-01', to: '2026-10-02', pageSize: 101 })
        .success,
    ).toBe(false);
  });
});
