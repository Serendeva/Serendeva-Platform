import { ANALYTICS_K_ANONYMITY_MIN, vendorAnalyticsResponseSchema } from '@serendeva/types';
import { describe, expect, it } from 'vitest';
import {
  buildVendorAnalytics,
  clickThroughRate,
  keysToHide,
  periodBounds,
  periodOf,
  type EventGroup,
  type SizeGroup,
} from '../analytics-aggregation';

const PERIOD = '2026-12';
const K = ANALYTICS_K_ANONYMITY_MIN;

/** `users` distinct shoppers, each with one impression and (optionally) one click, on one category. */
function shoppers(
  category: EventGroup['category'],
  users: number,
  { clicks = true, prefix = category }: { clicks?: boolean; prefix?: string } = {},
): EventGroup[] {
  return Array.from({ length: users }, (_, i) => `${prefix}_u${i}`).flatMap((userId) => [
    { category, type: 'IMPRESSION' as const, userId, count: 1 },
    ...(clicks ? [{ category, type: 'CLICK' as const, userId, count: 1 }] : []),
  ]);
}

const sizeRows = (size: string, users: number, prefix = size): SizeGroup[] =>
  Array.from({ length: users }, (_, i) => ({ size, userId: `${prefix}_s${i}`, count: 1 }));

const build = (events: EventGroup[], sizes: SizeGroup[] = []) =>
  buildVendorAnalytics({ period: PERIOD, events, sizes });

describe('the k-anonymity floor', () => {
  it('is 20 (DATA_LIFECYCLE.md §6)', () => {
    expect(K).toBe(20);
  });

  it('hides totals that fewer than 20 distinct users contributed to, however many events they made', () => {
    const lots = Array.from({ length: 19 }, (_, i) => ({
      category: 'TOP' as const,
      type: 'IMPRESSION' as const,
      userId: `u${i}`,
      count: 500,
    }));
    expect(build(lots).totals).toEqual({ suppressed: true });
  });

  it('shows totals at exactly 20 distinct users', () => {
    expect(build(shoppers('TOP', 20)).totals).toEqual({
      suppressed: false,
      impressions: 20,
      clicks: 20,
      clickThroughRate: 100,
    });
  });

  it('counts a person once however many events they made', () => {
    const one = { category: 'TOP' as const, userId: 'same', count: 1000 };
    const events: EventGroup[] = [
      { ...one, type: 'IMPRESSION' },
      { ...one, type: 'CLICK' },
    ];
    expect(build(events).totals).toEqual({ suppressed: true });
  });

  it('counts events from purged accounts as events but never as people', () => {
    const purged: EventGroup[] = Array.from({ length: 50 }, () => ({
      category: 'TOP',
      type: 'IMPRESSION',
      userId: null,
      count: 1,
    }));
    expect(build(purged).totals).toEqual({ suppressed: true });
    const mixed = build([...shoppers('TOP', 20), ...purged]);
    expect(mixed.totals).toMatchObject({ suppressed: false, impressions: 70 });
  });

  it('can be set per call, and every bucket then follows it', () => {
    const result = buildVendorAnalytics({
      period: PERIOD,
      events: shoppers('TOP', 3),
      sizes: sizeRows('M', 3),
      k: 3,
    });
    expect(result.totals.suppressed).toBe(false);
    expect(result.sizeDistribution).toEqual([{ suppressed: false, size: 'M', share: 100 }]);
  });
});

describe('click-through rate', () => {
  it('is a percentage with two decimals and zero without impressions', () => {
    expect(clickThroughRate(15_420, 892)).toBe(5.78);
    expect(clickThroughRate(0, 0)).toBe(0);
    expect(clickThroughRate(3, 1)).toBe(33.33);
  });
});

describe('top categories', () => {
  it('lists the visible ones by impressions, then clicks, then name, and the hidden ones after them', () => {
    const events = [
      ...shoppers('BOTTOM', 25),
      ...shoppers('TOP', 30, { clicks: false }),
      ...shoppers('DRESS', 5),
      ...shoppers('FOOTWEAR', 6),
    ];
    const { topCategories } = build(events);
    expect(topCategories.map((c) => c.category)).toEqual(['TOP', 'BOTTOM', 'DRESS', 'FOOTWEAR']);
    expect(topCategories[0]).toEqual({
      suppressed: false,
      category: 'TOP',
      impressions: 30,
      clicks: 0,
    });
    expect(topCategories[2]).toEqual({ suppressed: true, category: 'DRESS' });
    expect(topCategories[3]).toEqual({ suppressed: true, category: 'FOOTWEAR' });
  });

  it('puts a hidden category after the visible ones, by name, so its place gives no count away', () => {
    // DRESS is 5 people with 50 impressions: in count order it would come first and show that it
    // was seen more than TOP. BOTTOM is covered because DRESS stands for fewer than 20 people.
    const heavy = Array.from({ length: 5 }, (_, i): EventGroup => ({
      category: 'DRESS',
      type: 'IMPRESSION',
      userId: `d${i}`,
      count: 10,
    }));
    const events = [...shoppers('TOP', 30), ...shoppers('BOTTOM', 25), ...heavy];
    expect(build(events).topCategories).toEqual([
      { suppressed: false, category: 'TOP', impressions: 30, clicks: 30 },
      { suppressed: true, category: 'BOTTOM' },
      { suppressed: true, category: 'DRESS' },
    ]);
  });

  it('also hides the next smallest category when exactly one is hidden and the totals are visible', () => {
    // total - TOP - BOTTOM would give DRESS away, so BOTTOM (the smallest visible) goes too.
    const events = [...shoppers('TOP', 40), ...shoppers('BOTTOM', 22), ...shoppers('DRESS', 4)];
    const { totals, topCategories } = build(events);
    expect(totals.suppressed).toBe(false);
    expect(topCategories).toEqual([
      { suppressed: false, category: 'TOP', impressions: 40, clicks: 40 },
      { suppressed: true, category: 'BOTTOM' },
      { suppressed: true, category: 'DRESS' },
    ]);
  });

  it('hides the smallest visible category when the hidden ones together are still fewer than 20 people', () => {
    // total - TOP would be BOTTOM + DRESS: the events of 8 people, so TOP goes too.
    const events = [...shoppers('TOP', 40), ...shoppers('BOTTOM', 4), ...shoppers('DRESS', 4)];
    const { totals, topCategories } = build(events);
    expect(totals.suppressed).toBe(false);
    expect(topCategories.every((c) => c.suppressed)).toBe(true);
  });

  it('counts the same people once across hidden categories, so overlap does not reach the floor', () => {
    // BOTTOM and DRESS are 12 people each, but the same 12: together still 12 people.
    const same = { prefix: 'same' };
    const events = [
      ...shoppers('TOP', 40),
      ...shoppers('BOTTOM', 12, same),
      ...shoppers('DRESS', 12, same),
    ];
    expect(build(events).topCategories.every((c) => c.suppressed)).toBe(true);
  });

  it('leaves two hidden categories as they are once together they stand for 20 people', () => {
    // BOTTOM and DRESS are 12 different people each: 24 together, so their sum reveals no small group.
    const events = [...shoppers('TOP', 40), ...shoppers('BOTTOM', 12), ...shoppers('DRESS', 12)];
    const { topCategories } = build(events);
    expect(topCategories.filter((c) => c.suppressed).map((c) => c.category)).toEqual([
      'BOTTOM',
      'DRESS',
    ]);
    expect(topCategories[0]).toMatchObject({ category: 'TOP', suppressed: false });
  });

  it('has nothing to difference against when the totals are hidden, and then hides everything', () => {
    const { totals, topCategories } = build(shoppers('TOP', 5));
    expect(totals).toEqual({ suppressed: true });
    expect(topCategories).toEqual([{ suppressed: true, category: 'TOP' }]);
  });

  it('counts a person once per category, so a shopper in two categories counts in both', () => {
    const events: EventGroup[] = [
      ...Array.from({ length: 20 }, (_, i): EventGroup[] => [
        { category: 'TOP', type: 'IMPRESSION', userId: `u${i}`, count: 1 },
        { category: 'BOTTOM', type: 'IMPRESSION', userId: `u${i}`, count: 1 },
      ]).flat(),
    ];
    expect(build(events).topCategories.every((c) => !c.suppressed)).toBe(true);
  });
});

describe('size distribution', () => {
  it('gives shares in whole percent and hides sizes below the floor', () => {
    const sizes = [
      ...sizeRows('M', 35),
      ...sizeRows('L', 25),
      ...sizeRows('S', 24),
      ...sizeRows('XXL', 2, 'x'),
    ];
    const { sizeDistribution } = build([], sizes);
    expect(sizeDistribution).toEqual([
      { suppressed: false, size: 'M', share: 41 },
      { suppressed: false, size: 'L', share: 29 },
      { suppressed: true, size: 'S' },
      { suppressed: true, size: 'XXL' },
    ]);
  });

  it('hides the next smallest size too when exactly one is hidden, because shares add up to 100', () => {
    const sizes = [...sizeRows('M', 40), ...sizeRows('L', 22), ...sizeRows('XXL', 3, 'x')];
    expect(build([], sizes).sizeDistribution).toEqual([
      { suppressed: false, size: 'M', share: 62 },
      { suppressed: true, size: 'L' },
      { suppressed: true, size: 'XXL' },
    ]);
  });

  it('hides the smallest visible size when the hidden ones are fewer than 20 people between them', () => {
    const sizes = [
      ...sizeRows('M', 40),
      ...sizeRows('L', 22),
      ...sizeRows('XL', 4, 'x'),
      ...sizeRows('XXL', 4, 'y'),
    ];
    // XL and XXL are 8 people between them: L, the smaller visible size, is covered; M can stay.
    expect(build([], sizes).sizeDistribution).toEqual([
      { suppressed: false, size: 'M', share: 57 },
      { suppressed: true, size: 'L' },
      { suppressed: true, size: 'XL' },
      { suppressed: true, size: 'XXL' },
    ]);
  });

  it('puts a hidden size after the visible ones, by name, so its place gives no share away', () => {
    // XXL is 5 people with 100 recommendations: in count order it would come first.
    const heavy = Array.from({ length: 5 }, (_, i): SizeGroup => ({
      size: 'XXL',
      userId: `x${i}`,
      count: 20,
    }));
    const sizes = [...sizeRows('M', 30), ...sizeRows('L', 25), ...heavy];
    expect(build([], sizes).sizeDistribution).toEqual([
      { suppressed: false, size: 'M', share: 19 },
      { suppressed: true, size: 'L' },
      { suppressed: true, size: 'XXL' },
    ]);
  });

  it('shows every size when all reach the floor', () => {
    const { sizeDistribution } = build([], [...sizeRows('M', 20), ...sizeRows('L', 20)]);
    expect(sizeDistribution).toEqual([
      { suppressed: false, size: 'L', share: 50 },
      { suppressed: false, size: 'M', share: 50 },
    ]);
  });

  it('is empty without recommendations', () => {
    expect(build([], []).sizeDistribution).toEqual([]);
  });
});

describe('what leaves the module', () => {
  const events = [...shoppers('TOP', 30), ...shoppers('DRESS', 3, { prefix: 'secret' })];
  const sizes = [...sizeRows('M', 30), ...sizeRows('XXL', 2, 'secret')];
  const result = build(events, sizes);

  it('has no user reference, raw or derived', () => {
    const text = JSON.stringify(result);
    expect(text).not.toMatch(/_u\d|_s\d|secret|userId/);
  });

  it('gives every suppressed bucket an identity and nothing else', () => {
    const suppressed = [
      ...result.topCategories.filter((b) => b.suppressed),
      ...result.sizeDistribution.filter((b) => b.suppressed),
    ];
    expect(suppressed.length).toBeGreaterThan(0);
    for (const bucket of suppressed) {
      expect(Object.keys(bucket).sort()).toEqual(
        'category' in bucket ? ['category', 'suppressed'] : ['size', 'suppressed'],
      );
    }
  });

  it('passes the published response schema', () => {
    expect(vendorAnalyticsResponseSchema.parse(result)).toEqual(result);
  });
});

describe('keysToHide', () => {
  /** `people` names the pool the bucket's users come from: the same pool means the same people. */
  const bucket = (key: string, users: number, weight: number, people = key) => ({
    key,
    userIds: new Set(Array.from({ length: users }, (_, i) => `${people}_u${i}`)),
    weight,
  });

  it('hides nothing when every bucket reaches the floor', () => {
    expect(keysToHide([bucket('a', 20, 5), bucket('b', 30, 9)], 20, true)).toEqual(new Set());
  });

  it('breaks a tie between visible buckets by key, so the choice never depends on input order', () => {
    const forward = keysToHide(
      [bucket('a', 25, 7), bucket('b', 25, 7), bucket('c', 1, 1)],
      20,
      true,
    );
    const backward = keysToHide(
      [bucket('c', 1, 1), bucket('b', 25, 7), bucket('a', 25, 7)],
      20,
      true,
    );
    expect(forward).toEqual(new Set(['c', 'a']));
    expect(backward).toEqual(forward);
  });

  it('adds nothing once the hidden buckets together reach the floor with different people', () => {
    expect(
      keysToHide([bucket('a', 30, 9), bucket('b', 12, 3, 'p'), bucket('c', 12, 2, 'q')], 20, true),
    ).toEqual(new Set(['b', 'c']));
  });

  it('adds the smallest visible bucket when the hidden ones are the same few people', () => {
    expect(
      keysToHide([bucket('a', 30, 9), bucket('b', 12, 3, 'p'), bucket('c', 12, 2, 'p')], 20, true),
    ).toEqual(new Set(['b', 'c', 'a']));
  });

  it('does not add a second bucket when the buckets do not add up to a visible total', () => {
    expect(keysToHide([bucket('a', 25, 7), bucket('c', 1, 1)], 20, false)).toEqual(new Set(['c']));
  });
});

describe('periods', () => {
  it('names the month of an instant in UTC', () => {
    expect(periodOf(new Date('2026-12-31T23:59:59.999Z'))).toBe('2026-12');
    expect(periodOf(new Date('2027-01-01T00:00:00.000Z'))).toBe('2027-01');
  });

  it('is a half-open range that rolls over the year end', () => {
    expect(periodBounds('2026-12')).toEqual({
      from: new Date('2026-12-01T00:00:00.000Z'),
      to: new Date('2027-01-01T00:00:00.000Z'),
    });
    expect(periodBounds('2026-02').to).toEqual(new Date('2026-03-01T00:00:00.000Z'));
  });
});
