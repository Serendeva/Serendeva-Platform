import type { GarmentSortKey, ListGarmentsQuery } from '@serendeva/types';

export type SortId =
  | 'newest'
  | 'oldest'
  | 'mostWorn'
  | 'leastWorn'
  | 'recentlyWorn'
  | 'longestUnworn'
  | 'nameAsc'
  | 'nameDesc';

export interface SortOption {
  readonly id: SortId;
  /** In the sort sheet. */
  readonly label: string;
  /** On the Sort chip, which has less room. */
  readonly shortLabel: string;
  /** Both are what `GET /wardrobe/garments` reads, so only orders the API takes can be chosen. */
  readonly sort: GarmentSortKey;
  readonly order: ListGarmentsQuery['order'];
}

const option = (
  id: SortId,
  label: string,
  shortLabel: string,
  sort: GarmentSortKey,
  order: SortOption['order'],
): SortOption => ({ id, label, shortLabel, sort, order });

const NEWEST = option('newest', 'Newest added', 'Newest', 'createdAt', 'desc');

/**
 * The orders the wardrobe offers, in the order of the sheet. Never-worn items come first under
 * "Not worn for longest" and unnamed items come last under both name orders (the API's rules).
 */
export const SORT_OPTIONS: readonly SortOption[] = [
  NEWEST,
  option('oldest', 'Oldest first', 'Oldest', 'createdAt', 'asc'),
  option('mostWorn', 'Most worn', 'Most worn', 'wearCount', 'desc'),
  option('leastWorn', 'Least worn', 'Least worn', 'wearCount', 'asc'),
  option(
    'recentlyWorn',
    'Recently worn',
    'Recently worn',
    'lastWornAt',
    'desc',
  ),
  option(
    'longestUnworn',
    'Not worn for longest',
    'Longest unworn',
    'lastWornAt',
    'asc',
  ),
  option('nameAsc', 'Name A to Z', 'A to Z', 'name', 'asc'),
  option('nameDesc', 'Name Z to A', 'Z to A', 'name', 'desc'),
];

/** What the API applies when no sort is sent. */
export const DEFAULT_SORT_ID: SortId = 'newest';

export function sortOption(id: SortId): SortOption {
  return SORT_OPTIONS.find(option => option.id === id) ?? NEWEST;
}
