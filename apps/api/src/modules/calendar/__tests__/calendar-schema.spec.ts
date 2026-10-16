import { describe, expect, it } from 'vitest';
import {
  createCalendarEventSchema,
  listCalendarEventsQuerySchema,
  updateCalendarEventSchema,
} from '@serendeva/types';

const valid = { title: 'Wedding', startAt: '2026-11-08T10:00:00+05:30' };

describe('createCalendarEventSchema', () => {
  it('accepts a minimal event', () => {
    expect(createCalendarEventSchema.safeParse(valid).success).toBe(true);
  });

  it('requires an explicit UTC offset on datetimes', () => {
    expect(
      createCalendarEventSchema.safeParse({ ...valid, startAt: '2026-11-08T10:00:00' }).success,
    ).toBe(false);
  });

  it('rejects a whitespace-only title', () => {
    expect(createCalendarEventSchema.safeParse({ ...valid, title: '   ' }).success).toBe(false);
  });

  it('rejects an event that ends before it starts', () => {
    const result = createCalendarEventSchema.safeParse({
      ...valid,
      endAt: '2026-11-08T09:00:00+05:30',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['endAt']);
  });

  it('compares start and end as instants, not as strings', () => {
    // 10:00+05:30 is 04:30Z; 05:00Z is later even though "05:00" sorts before "10:00".
    expect(
      createCalendarEventSchema.safeParse({ ...valid, endAt: '2026-11-08T05:00:00Z' }).success,
    ).toBe(true);
  });

  it('rejects a latitude without a longitude', () => {
    expect(createCalendarEventSchema.safeParse({ ...valid, latitude: 6.9 }).success).toBe(false);
    expect(
      createCalendarEventSchema.safeParse({ ...valid, latitude: 6.9, longitude: 79.8 }).success,
    ).toBe(true);
  });

  it('rejects an unknown timezone and accepts an IANA one', () => {
    expect(
      createCalendarEventSchema.safeParse({ ...valid, timezone: 'Mars/Olympus' }).success,
    ).toBe(false);
    expect(
      createCalendarEventSchema.safeParse({ ...valid, timezone: 'Asia/Colombo' }).success,
    ).toBe(true);
  });

  it('rejects an occasion outside the enum', () => {
    expect(createCalendarEventSchema.safeParse({ ...valid, occasion: 'BRUNCH' }).success).toBe(
      false,
    );
  });
});

describe('updateCalendarEventSchema', () => {
  it('accepts an empty patch and single-field patches', () => {
    expect(updateCalendarEventSchema.safeParse({}).success).toBe(true);
    expect(updateCalendarEventSchema.safeParse({ dressCode: 'Formal' }).success).toBe(true);
  });

  it('accepts null to clear a nullable field', () => {
    expect(updateCalendarEventSchema.safeParse({ endAt: null, occasion: null }).success).toBe(true);
  });

  it('accepts clearing both coordinates, but not just one', () => {
    expect(updateCalendarEventSchema.safeParse({ latitude: null, longitude: null }).success).toBe(
      true,
    );
    expect(updateCalendarEventSchema.safeParse({ latitude: null, longitude: 79.8 }).success).toBe(
      false,
    );
  });

  it('still enforces the start/end order when a patch carries both', () => {
    expect(
      updateCalendarEventSchema.safeParse({
        startAt: '2026-11-08T10:00:00Z',
        endAt: '2026-11-08T09:00:00Z',
      }).success,
    ).toBe(false);
  });
});

describe('listCalendarEventsQuerySchema', () => {
  it('applies pagination defaults and coerces query strings', () => {
    expect(listCalendarEventsQuerySchema.parse({})).toMatchObject({ page: 1, pageSize: 20 });
    expect(listCalendarEventsQuerySchema.parse({ page: '2', pageSize: '50' })).toMatchObject({
      page: 2,
      pageSize: 50,
    });
  });

  it('caps pageSize at 100', () => {
    expect(listCalendarEventsQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });

  it('rejects a malformed date and a reversed range', () => {
    expect(listCalendarEventsQuerySchema.safeParse({ from: '07/07/2026' }).success).toBe(false);
    expect(
      listCalendarEventsQuerySchema.safeParse({ from: '2026-07-31', to: '2026-07-07' }).success,
    ).toBe(false);
  });

  it('accepts a same-day range', () => {
    expect(
      listCalendarEventsQuerySchema.safeParse({ from: '2026-07-07', to: '2026-07-07' }).success,
    ).toBe(true);
  });
});
