import { describe, expect, it } from 'vitest';
import { sizeRecommendationResponseSchema } from '../size';
import { collectSchemaKeys, FORBIDDEN_VENDOR_KEYS } from './schema-keys';

describe('sizeRecommendationResponseSchema', () => {
  it('parses a recommendation with an alternative', () => {
    const r = sizeRecommendationResponseSchema.parse({
      outfitItemId: 'oi_1',
      recommendedSize: 'M',
      confidence: 0.82,
      fitDescription: 'Slightly loose',
      alternativeSize: 'S',
    });
    expect(r.recommendedSize).toBe('M');
  });

  it('allows no fit text and no alternative', () => {
    const r = sizeRecommendationResponseSchema.parse({
      outfitItemId: 'oi_1',
      recommendedSize: 'L',
      confidence: 0.5,
      fitDescription: null,
      alternativeSize: null,
    });
    expect(r.alternativeSize).toBeNull();
  });

  it('keeps confidence within 0..1', () => {
    expect(() =>
      sizeRecommendationResponseSchema.parse({
        outfitItemId: 'oi_1',
        recommendedSize: 'M',
        confidence: 1.2,
        fitDescription: null,
        alternativeSize: null,
      }),
    ).toThrow();
  });

  it('contains no body measurement or identity field', () => {
    const keys = collectSchemaKeys(sizeRecommendationResponseSchema);
    for (const forbidden of FORBIDDEN_VENDOR_KEYS) expect(keys.has(forbidden)).toBe(false);
  });
});
