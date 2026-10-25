import {
  SEASON,
  garmentSearchSchema,
  type GarmentCategory,
  type GarmentStyle,
  type Season,
} from '@serendeva/types';
import type { GarmentFilter } from '../types';
import { DEFAULT_SORT_ID, sortOption, type SortId } from './sort';

/** Everything the person has chosen to find a garment by. `search` is the term as it stands now. */
export interface FindState {
  readonly category: GarmentCategory | null;
  readonly favoritesOnly: boolean;
  readonly search: string;
  readonly style: GarmentStyle | null;
  readonly season: Season | null;
  readonly sortId: SortId;
}

export const SEASON_LABELS: Readonly<Record<Season, string>> = {
  [SEASON.SPRING]: 'Spring',
  [SEASON.SUMMER]: 'Summer',
  [SEASON.AUTUMN]: 'Autumn',
  [SEASON.WINTER]: 'Winter',
  [SEASON.ALL_SEASON]: 'All season',
};

export const SEASONS = Object.keys(SEASON_LABELS) as Season[];

/**
 * The term to send, or nothing: trimmed, and absent when the API would refuse it (empty,
 * longer than 60, a NUL byte). A cleared box must leave the parameter out, not send it empty.
 */
export function searchTermOf(raw: string): string | undefined {
  const parsed = garmentSearchSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/** How many of the filter sheet's choices (style, season) are set. */
export function activeFilterCount(
  state: Pick<FindState, 'style' | 'season'>,
): number {
  return (state.style ? 1 : 0) + (state.season ? 1 : 0);
}

/**
 * The request for what is chosen. Only what narrows or reorders the list is included, so
 * "nothing chosen" is the same request, and the same cache entry, however it was reached.
 */
export function toListQuery(state: FindState): GarmentFilter {
  const search = searchTermOf(state.search);
  const sort = sortOption(state.sortId);
  return {
    ...(state.category ? { category: state.category } : {}),
    ...(state.favoritesOnly ? { favoritesOnly: true } : {}),
    ...(search ? { search } : {}),
    ...(state.style ? { style: state.style } : {}),
    ...(state.season ? { season: state.season } : {}),
    ...(state.sortId === DEFAULT_SORT_ID
      ? {}
      : { sort: sort.sort, order: sort.order }),
  };
}
