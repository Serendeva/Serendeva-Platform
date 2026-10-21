import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_K_ANONYMITY_MIN,
  trackCatalogEventSchema,
  vendorAnalyticsQuerySchema,
  vendorAnalyticsResponseSchema,
} from '../analytics';
import { collectSchemaKeys, FORBIDDEN_VENDOR_KEYS } from './schema-keys';

const visible = { suppressed: false, impressions: 6200, clicks: 412 } as const;

const response = {
  period: '2026-07',
  totals: { suppressed: false, impressions: 15420, clicks: 892, clickThroughRate: 5.78 },
  topCategories: [
    { category: 'TOP', ...visible },
    { category: 'BOTTOM', suppressed: true },
  ],
  sizeDistribution: [
    { size: 'M', suppressed: false, share: 35 },
    { size: 'XXL', suppressed: true },
  ],
};

describe('ANALYTICS_K_ANONYMITY_MIN', () => {
  it('is 20 (DATA_LIFECYCLE.md §6)', () => {
    expect(ANALYTICS_K_ANONYMITY_MIN).toBe(20);
  });
});

describe('vendorAnalyticsResponseSchema', () => {
  it('parses visible and suppressed buckets side by side', () => {
    const r = vendorAnalyticsResponseSchema.parse(response);
    expect(r.topCategories[1]).toEqual({ category: 'BOTTOM', suppressed: true });
  });

  it('a suppressed bucket carries no numbers at all', () => {
    const r = vendorAnalyticsResponseSchema.parse({
      ...response,
      topCategories: [{ category: 'TOP', suppressed: true, impressions: 3, clicks: 1 }],
    });
    expect(r.topCategories[0]).toEqual({ category: 'TOP', suppressed: true });
  });

  it('rejects a visible bucket with a missing count', () => {
    expect(() =>
      vendorAnalyticsResponseSchema.parse({
        ...response,
        topCategories: [{ category: 'TOP', suppressed: false, impressions: 10 }],
      }),
    ).toThrow();
  });

  it('checks the period shape in the response too', () => {
    expect(vendorAnalyticsResponseSchema.safeParse({ ...response, period: 'July' }).success).toBe(
      false,
    );
  });

  it('can suppress the totals when the whole period is under the floor', () => {
    const r = vendorAnalyticsResponseSchema.parse({ ...response, totals: { suppressed: true } });
    expect(r.totals).toEqual({ suppressed: true });
  });

  it('contains no user or body field anywhere', () => {
    const keys = collectSchemaKeys(vendorAnalyticsResponseSchema);
    // Positive control: the walker does see nested bucket fields, so an empty result means "absent".
    expect(keys.has('impressions')).toBe(true);
    for (const forbidden of FORBIDDEN_VENDOR_KEYS) expect(keys.has(forbidden)).toBe(false);
  });
});

describe('vendorAnalyticsQuerySchema', () => {
  it('accepts a YYYY-MM period and rejects other shapes', () => {
    expect(vendorAnalyticsQuerySchema.parse({ period: '2026-07' }).period).toBe('2026-07');
    expect(() => vendorAnalyticsQuerySchema.parse({ period: '2026-13' })).toThrow();
    expect(() => vendorAnalyticsQuerySchema.parse({ period: 'July' })).toThrow();
  });

  it('period is optional (server picks the current month)', () => {
    expect(vendorAnalyticsQuerySchema.parse({}).period).toBeUndefined();
  });
});

describe('trackCatalogEventSchema', () => {
  it('accepts an impression with coarse context', () => {
    const r = trackCatalogEventSchema.parse({
      catalogItemId: 'cat_1',
      type: 'IMPRESSION',
      context: { occasion: 'WORK', source: 'RECOMMENDATION' },
    });
    expect(r.type).toBe('IMPRESSION');
  });

  it('rejects free-form context so body data cannot ride along', () => {
    expect(() =>
      trackCatalogEventSchema.parse({
        catalogItemId: 'cat_1',
        type: 'CLICK',
        context: { occasion: 'WORK', chestCm: 96 },
      }),
    ).toThrow();
  });

  it('rejects an event type outside the enum', () => {
    expect(() =>
      trackCatalogEventSchema.parse({ catalogItemId: 'cat_1', type: 'PURCHASE' }),
    ).toThrow();
  });
});
