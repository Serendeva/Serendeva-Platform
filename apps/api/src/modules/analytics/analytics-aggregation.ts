import {
  ANALYTICS_K_ANONYMITY_MIN,
  CATALOG_EVENT_TYPE,
  type CatalogEventType,
  type GarmentCategory,
  type VendorAnalyticsResponse,
} from '@serendeva/types';

/**
 * The aggregation behind the vendor dashboard (DATA_LIFECYCLE.md §6), kept free of I/O so the privacy rules
 * can be tested without a database. It is the only place that sees a user reference next to an event, and
 * it returns counts only: a bucket that fewer than `k` distinct users contributed to carries no number.
 */

/** Raw events of one (item, type, user) combination in the period. `userId` is null after an account purge. */
export interface EventGroup {
  readonly category: GarmentCategory;
  readonly type: CatalogEventType;
  readonly userId: string | null;
  readonly count: number;
}

/** Size recommendations of one (size, user) combination in the period. */
export interface SizeGroup {
  readonly size: string;
  readonly userId: string;
  readonly count: number;
}

interface Tally {
  impressions: number;
  clicks: number;
  readonly users: Set<string>;
}

const newTally = (): Tally => ({ impressions: 0, clicks: 0, users: new Set() });

function addEvents(tally: Tally, group: EventGroup): void {
  if (group.type === CATALOG_EVENT_TYPE.IMPRESSION) tally.impressions += group.count;
  else tally.clicks += group.count;
  // A purged account (null) still counts as an event, but it can never count as a person.
  if (group.userId !== null) tally.users.add(group.userId);
}

/** Percent, two decimals; no impressions means no rate rather than a division by zero. */
export const clickThroughRate = (impressions: number, clicks: number): number =>
  impressions === 0 ? 0 : Math.round((clicks / impressions) * 10_000) / 100;

interface Candidate {
  readonly key: string;
  /** The distinct accounts behind the bucket, kept so the hidden buckets can be counted together. */
  readonly userIds: ReadonlySet<string>;
  /** Used only to pick which visible bucket goes next when the hidden ones must be covered. */
  readonly weight: number;
}

/**
 * The keys to hide. Every bucket below `k` users goes. When the buckets add up to a total that stays
 * visible, `total - sum of the visible` gives the sum of the hidden ones, so that sum must stand for at
 * least `k` distinct accounts as well: one hidden bucket, or several that share the same few people, would
 * otherwise hand over a count that fewer than `k` people made. When the hidden buckets together fall short,
 * the smallest visible bucket (at least `k` accounts by itself) is hidden too, which settles it.
 */
export function keysToHide(
  candidates: readonly Candidate[],
  k: number,
  addsUpToAVisibleTotal: boolean,
): Set<string> {
  const hiddenCandidates = candidates.filter((c) => c.userIds.size < k);
  const hidden = new Set(hiddenCandidates.map((c) => c.key));
  const hiddenPeople = new Set(hiddenCandidates.flatMap((c) => [...c.userIds]));
  if (addsUpToAVisibleTotal && hidden.size > 0 && hiddenPeople.size < k) {
    const smallestVisible = candidates
      .filter((c) => !hidden.has(c.key))
      .sort((a, b) => a.weight - b.weight || a.key.localeCompare(b.key))[0];
    if (smallestVisible) hidden.add(smallestVisible.key);
  }
  return hidden;
}

/**
 * The hidden buckets, by name. They follow the visible ones: placed among them in count order, a hidden
 * bucket's position would bound its number (DESIGN_SYSTEM.md §5.3 allows no hint of one).
 */
function withheldLast<Key extends string>(keys: readonly Key[]): Key[] {
  return [...keys].sort((a, b) => a.localeCompare(b));
}

function buildTotals(events: readonly EventGroup[], k: number): VendorAnalyticsResponse['totals'] {
  const tally = newTally();
  for (const group of events) addEvents(tally, group);
  if (tally.users.size < k) return { suppressed: true };
  return {
    suppressed: false,
    impressions: tally.impressions,
    clicks: tally.clicks,
    clickThroughRate: clickThroughRate(tally.impressions, tally.clicks),
  };
}

function buildCategories(
  events: readonly EventGroup[],
  k: number,
  totalsVisible: boolean,
): VendorAnalyticsResponse['topCategories'] {
  const byCategory = new Map<GarmentCategory, Tally>();
  for (const group of events) {
    const tally = byCategory.get(group.category) ?? newTally();
    addEvents(tally, group);
    byCategory.set(group.category, tally);
  }
  const categories = [...byCategory.entries()]
    .map(([category, tally]) => ({ category, tally }))
    // Most shown first; the name settles a tie so the order never depends on the database. Hidden
    // ones are moved after the visible ones below.
    .sort(
      (a, b) =>
        b.tally.impressions - a.tally.impressions ||
        b.tally.clicks - a.tally.clicks ||
        a.category.localeCompare(b.category),
    );
  const hidden = keysToHide(
    categories.map(({ category, tally }) => ({
      key: category,
      userIds: tally.users,
      weight: tally.impressions,
    })),
    k,
    totalsVisible,
  );
  const visible: VendorAnalyticsResponse['topCategories'] = categories
    .filter(({ category }) => !hidden.has(category))
    .map(({ category, tally }) => ({
      suppressed: false,
      category,
      impressions: tally.impressions,
      clicks: tally.clicks,
    }));
  const withheld: VendorAnalyticsResponse['topCategories'] = withheldLast(
    categories.map(({ category }) => category).filter((category) => hidden.has(category)),
  ).map((category) => ({ suppressed: true, category }));
  return [...visible, ...withheld];
}

function buildSizes(
  sizes: readonly SizeGroup[],
  k: number,
): VendorAnalyticsResponse['sizeDistribution'] {
  const bySize = new Map<string, { count: number; users: Set<string> }>();
  let total = 0;
  for (const group of sizes) {
    const entry = bySize.get(group.size) ?? { count: 0, users: new Set<string>() };
    entry.count += group.count;
    entry.users.add(group.userId);
    bySize.set(group.size, entry);
    total += group.count;
  }
  const rows = [...bySize.entries()]
    .map(([size, entry]) => ({ size, ...entry }))
    .sort((a, b) => b.count - a.count || a.size.localeCompare(b.size));
  // The shares add up to 100, so they always count as adding up to a visible total.
  const hidden = keysToHide(
    rows.map((row) => ({ key: row.size, userIds: row.users, weight: row.count })),
    k,
    true,
  );
  const visible: VendorAnalyticsResponse['sizeDistribution'] = rows
    .filter((row) => !hidden.has(row.size))
    .map((row) => ({
      suppressed: false,
      size: row.size,
      share: Math.round((row.count / total) * 100),
    }));
  const withheld: VendorAnalyticsResponse['sizeDistribution'] = withheldLast(
    rows.map((row) => row.size).filter((size) => hidden.has(size)),
  ).map((size) => ({ suppressed: true, size }));
  return [...visible, ...withheld];
}

export function buildVendorAnalytics(input: {
  readonly period: string;
  readonly events: readonly EventGroup[];
  readonly sizes: readonly SizeGroup[];
  readonly k?: number;
}): VendorAnalyticsResponse {
  const k = input.k ?? ANALYTICS_K_ANONYMITY_MIN;
  const totals = buildTotals(input.events, k);
  return {
    period: input.period,
    totals,
    topCategories: buildCategories(input.events, k, !totals.suppressed),
    sizeDistribution: buildSizes(input.sizes, k),
  };
}

/** `YYYY-MM` of an instant, in UTC (the same month everywhere, whatever the server's time zone). */
export function periodOf(instant: Date): string {
  return instant.toISOString().slice(0, 7);
}

/** The half-open range `[from, to)` of a `YYYY-MM` period, in UTC. */
export function periodBounds(period: string): { from: Date; to: Date } {
  const [year, month] = period.split('-').map(Number) as [number, number];
  return { from: new Date(Date.UTC(year, month - 1, 1)), to: new Date(Date.UTC(year, month, 1)) };
}
