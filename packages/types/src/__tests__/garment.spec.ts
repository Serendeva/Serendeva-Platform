import { describe, expect, it } from 'vitest';
import { createGarmentSchema, updateGarmentSchema } from '../garment';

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
