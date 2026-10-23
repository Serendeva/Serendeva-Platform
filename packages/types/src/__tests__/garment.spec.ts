import { describe, expect, it } from 'vitest';
import {
  ANALYSIS_FORGOTTEN_LIMIT,
  ANALYSIS_MOST_WORN_LIMIT,
  ANALYSIS_UNWORN_DAYS,
  GARMENT_SEARCH_MAX_LENGTH,
  createGarmentSchema,
  listGarmentsQuerySchema,
  updateGarmentSchema,
  wardrobeAnalysisResponseSchema,
} from '../garment';

describe('createGarmentSchema season', () => {
  it('accepts an array of seasons', () => {
    expect(createGarmentSchema.parse({ season: ['SUMMER', 'WINTER'] }).season).toEqual([
      'SUMMER',
      'WINTER',
    ]);
  });

  it('wraps a single multipart value (one repeated form field arrives as a bare string)', () => {
    expect(createGarmentSchema.parse({ season: 'SUMMER' }).season).toEqual(['SUMMER']);
  });

  it('allows season to be omitted', () => {
    expect(createGarmentSchema.parse({}).season).toBeUndefined();
  });

  it.each([
    ['an unknown season string', { season: 'MONSOON' }],
    ['an unknown season in an array', { season: ['SUMMER', 'MONSOON'] }],
    ['a number', { season: 3 }],
    ['an empty string', { season: '' }],
  ])('rejects %s', (_label, body) => {
    expect(createGarmentSchema.safeParse(body).success).toBe(false);
  });

  it('applies to updates too', () => {
    expect(updateGarmentSchema.parse({ season: 'AUTUMN' }).season).toEqual(['AUTUMN']);
  });
});

describe('listGarmentsQuerySchema', () => {
  it('defaults to newest first, page 1, no search', () => {
    expect(listGarmentsQuerySchema.parse({})).toEqual({
      sort: 'createdAt',
      order: 'desc',
      page: 1,
      pageSize: 20,
    });
  });

  it.each(['createdAt', 'lastWornAt', 'wearCount', 'name'])('accepts sort=%s', (sort) => {
    expect(listGarmentsQuerySchema.parse({ sort }).sort).toBe(sort);
  });

  it.each([['price'], ['id'], ['']])('rejects sort=%j', (sort) => {
    expect(listGarmentsQuerySchema.safeParse({ sort }).success).toBe(false);
  });

  describe('search', () => {
    it('is trimmed', () => {
      expect(listGarmentsQuerySchema.parse({ search: '  blue shirt \t' }).search).toBe(
        'blue shirt',
      );
    });

    it('keeps % and _ as plain characters', () => {
      expect(listGarmentsQuerySchema.parse({ search: '50%_off' }).search).toBe('50%_off');
    });

    it('accepts exactly the maximum length and rejects one more', () => {
      const atLimit = 'a'.repeat(GARMENT_SEARCH_MAX_LENGTH);
      expect(listGarmentsQuerySchema.safeParse({ search: atLimit }).success).toBe(true);
      expect(listGarmentsQuerySchema.safeParse({ search: `${atLimit}a` }).success).toBe(false);
    });

    it('counts length after trimming', () => {
      const padded = ` ${'a'.repeat(GARMENT_SEARCH_MAX_LENGTH)} `;
      expect(listGarmentsQuerySchema.safeParse({ search: padded }).success).toBe(true);
    });

    it.each([[''], ['   '], ['\t\n']])(
      'rejects an empty or whitespace-only search %j',
      (search) => {
        expect(listGarmentsQuerySchema.safeParse({ search }).success).toBe(false);
      },
    );

    it('rejects a NUL byte (Postgres cannot store or match it)', () => {
      expect(listGarmentsQuerySchema.safeParse({ search: 'a\u0000b' }).success).toBe(false);
    });

    it('rejects a repeated search parameter', () => {
      expect(listGarmentsQuerySchema.safeParse({ search: ['a', 'b'] }).success).toBe(false);
    });
  });
});

describe('wardrobeAnalysisResponseSchema', () => {
  const garment = {
    id: 'gar_1',
    name: 'White shirt',
    category: 'TOP',
    style: 'CASUAL',
    primaryColor: '#FFFFFF',
    processedImageUrl: 'https://r2.example.test/a',
    thumbnailUrl: null,
    wearCount: 3,
    lastWornAt: '2026-10-01T00:00:00.000Z',
    isFavorite: false,
    status: 'READY',
  };
  const payload = {
    totalCount: 3,
    readyCount: 2,
    favoriteCount: 1,
    wornLast30Days: 1,
    neverWornCount: 1,
    unwornForDays30: 1,
    byCategory: { TOP: 1, UNCATEGORIZED: 1 },
    byStyle: { CASUAL: 1, UNSTYLED: 1 },
    mostWorn: [garment],
    forgotten: [{ ...garment, wearCount: 0, lastWornAt: null }],
  };

  it('has the documented limits', () => {
    expect([ANALYSIS_UNWORN_DAYS, ANALYSIS_MOST_WORN_LIMIT, ANALYSIS_FORGOTTEN_LIMIT]).toEqual([
      30, 5, 10,
    ]);
  });

  it('accepts a full payload, including the buckets for garments with no category or style', () => {
    expect(wardrobeAnalysisResponseSchema.parse(payload)).toEqual(payload);
  });

  it('accepts an empty closet', () => {
    const empty = {
      totalCount: 0,
      readyCount: 0,
      favoriteCount: 0,
      wornLast30Days: 0,
      neverWornCount: 0,
      unwornForDays30: 0,
      byCategory: {},
      byStyle: {},
      mostWorn: [],
      forgotten: [],
    };
    expect(wardrobeAnalysisResponseSchema.parse(empty)).toEqual(empty);
  });

  it('rejects a payload that is missing a field or has a negative count', () => {
    const { forgotten: _forgotten, ...withoutForgotten } = payload;
    expect(wardrobeAnalysisResponseSchema.safeParse(withoutForgotten).success).toBe(false);
    expect(wardrobeAnalysisResponseSchema.safeParse({ ...payload, readyCount: -1 }).success).toBe(
      false,
    );
  });

  it('rejects a garment carrying an unknown status', () => {
    const bad = { ...payload, mostWorn: [{ ...garment, status: 'DONE' }] };
    expect(wardrobeAnalysisResponseSchema.safeParse(bad).success).toBe(false);
  });
});
