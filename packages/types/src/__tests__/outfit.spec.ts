import { describe, expect, it } from 'vitest';
import { OCCASION } from '../enums';
import {
  OUTFIT_MAX_ITEMS,
  createOutfitSchema,
  dailySuggestionsQuerySchema,
  eventSuggestionsBodySchema,
  outfitListQuerySchema,
  wearOutfitSchema,
} from '../outfit';

describe('createOutfitSchema', () => {
  it('accepts the minimal body', () => {
    expect(createOutfitSchema.parse({ garmentIds: ['g_1'] })).toEqual({ garmentIds: ['g_1'] });
  });

  it('trims the name and accepts a known occasion', () => {
    const occasion = Object.values(OCCASION)[0];
    expect(
      createOutfitSchema.parse({ garmentIds: ['g_1', 'g_2'], name: '  Date night  ', occasion }),
    ).toMatchObject({ name: 'Date night', occasion });
  });

  it('still accepts non-Latin and emoji names', () => {
    expect(
      createOutfitSchema.safeParse({ garmentIds: ['g_1'], name: 'සවස් ඇඳුම 👗' }).success,
    ).toBe(true);
  });

  it('accepts exactly the maximum number of items', () => {
    const ids = Array.from({ length: OUTFIT_MAX_ITEMS }, (_, i) => `g_${i}`);
    expect(createOutfitSchema.safeParse({ garmentIds: ids }).success).toBe(true);
  });

  it('keeps the maximum at 12', () => {
    expect(OUTFIT_MAX_ITEMS).toBe(12);
  });

  it.each([
    ['no garments', { garmentIds: [] }],
    ['a missing garmentIds', {}],
    ['too many garments', { garmentIds: Array.from({ length: 13 }, (_, i) => `g_${i}`) }],
    ['duplicate garment ids', { garmentIds: ['g_1', 'g_1'] }],
    ['an empty-string garment id', { garmentIds: [''] }],
    ['a non-string garment id', { garmentIds: [42] }],
    ['a blank name', { garmentIds: ['g_1'], name: '   ' }],
    ['an 81-character name', { garmentIds: ['g_1'], name: 'x'.repeat(81) }],
    ['a zero-width-only name', { garmentIds: ['g_1'], name: '\u200B\u200B' }],
    ['a control-character-only name', { garmentIds: ['g_1'], name: '\u0007\u0008' }],
    ['a BOM-only name', { garmentIds: ['g_1'], name: '\uFEFF' }],
    ['an unknown occasion', { garmentIds: ['g_1'], occasion: 'PICNIC' }],
    ['a client-chosen source', { garmentIds: ['g_1'], source: 'VENDOR' }],
    ['a client-chosen owner', { garmentIds: ['g_1'], userId: 'u_2' }],
    ['a client-chosen isSaved', { garmentIds: ['g_1'], isSaved: false }],
  ])('rejects %s', (_label, body) => {
    expect(createOutfitSchema.safeParse(body).success).toBe(false);
  });
});

describe('outfitListQuerySchema', () => {
  it('applies pagination defaults', () => {
    expect(outfitListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it.each([
    ['true', true],
    ['false', false],
    ['1', true],
    ['0', false],
  ])('parses isSaved=%s as %s (never the z.coerce.boolean inversion)', (raw, expected) => {
    expect(outfitListQuerySchema.parse({ isSaved: raw }).isSaved).toBe(expected);
  });

  it.each([
    ['an unknown occasion', { occasion: 'PICNIC' }],
    ['pageSize above the cap', { pageSize: '101' }],
    ['isSaved=maybe', { isSaved: 'maybe' }],
    ['unknown keys', { userId: 'u_2' }],
  ])('rejects %s', (_label, query) => {
    expect(outfitListQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('dailySuggestionsQuerySchema', () => {
  it('accepts no query and leaves refresh unset', () => {
    expect(dailySuggestionsQuerySchema.parse({})).toEqual({});
  });

  it('reads refresh as a boolean from its query-string form', () => {
    expect(dailySuggestionsQuerySchema.parse({ refresh: 'true' })).toEqual({ refresh: true });
    expect(dailySuggestionsQuerySchema.parse({ refresh: 'false' })).toEqual({ refresh: false });
  });

  it('rejects unknown keys and a non-boolean refresh', () => {
    expect(dailySuggestionsQuerySchema.safeParse({ bogus: '1' }).success).toBe(false);
    expect(dailySuggestionsQuerySchema.safeParse({ refresh: 'maybe' }).success).toBe(false);
  });
});

describe('eventSuggestionsBodySchema', () => {
  it('needs the calendar event id; refresh is optional', () => {
    expect(eventSuggestionsBodySchema.parse({ calendarEventId: 'evt_1' })).toEqual({
      calendarEventId: 'evt_1',
    });
    expect(eventSuggestionsBodySchema.parse({ calendarEventId: 'evt_1', refresh: true })).toEqual({
      calendarEventId: 'evt_1',
      refresh: true,
    });
  });

  it('rejects a missing, blank or oversized id, a non-boolean refresh and unknown keys', () => {
    expect(eventSuggestionsBodySchema.safeParse({}).success).toBe(false);
    expect(eventSuggestionsBodySchema.safeParse({ calendarEventId: '   ' }).success).toBe(false);
    expect(eventSuggestionsBodySchema.safeParse({ calendarEventId: 'x'.repeat(65) }).success).toBe(
      false,
    );
    expect(
      eventSuggestionsBodySchema.safeParse({ calendarEventId: 'evt_1', refresh: 'true' }).success,
    ).toBe(false);
    expect(
      eventSuggestionsBodySchema.safeParse({ calendarEventId: 'evt_1', userId: 'u' }).success,
    ).toBe(false);
  });
});

describe('wearOutfitSchema', () => {
  it('accepts an empty body (rating and notes are optional)', () => {
    expect(wearOutfitSchema.parse({})).toEqual({});
  });

  it('accepts a whole-number rating from 1 to 5 and trims notes', () => {
    expect(wearOutfitSchema.parse({ rating: 5, notes: '  loved it  ' })).toEqual({
      rating: 5,
      notes: 'loved it',
    });
  });

  it.each([
    { rating: 0 },
    { rating: 6 },
    { rating: 3.5 },
    { rating: '4' },
    { notes: 'x'.repeat(501) },
    { wornAt: 'now' },
  ])('rejects %j', (body) => {
    expect(wearOutfitSchema.safeParse(body).success).toBe(false);
  });
});
