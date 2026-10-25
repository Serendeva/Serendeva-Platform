import { GARMENT_SORT_KEYS } from '@serendeva/types';
import {
  DEFAULT_SORT_ID,
  SORT_OPTIONS,
  sortOption,
} from '../../../../src/features/wardrobe/utils/sort';
import {
  activeFilterCount,
  searchTermOf,
  toListQuery,
  type FindState,
} from '../../../../src/features/wardrobe/utils/filters';

const none: FindState = {
  category: null,
  favoritesOnly: false,
  search: '',
  style: null,
  season: null,
  sortId: DEFAULT_SORT_ID,
};

describe('sort options', () => {
  it('start with the newest, and every key is one the API takes', () => {
    expect(DEFAULT_SORT_ID).toBe('newest');
    for (const option of SORT_OPTIONS) {
      expect(GARMENT_SORT_KEYS).toContain(option.sort);
    }
  });

  it('pairs each with the key and direction the API reads', () => {
    expect(
      SORT_OPTIONS.map(({ label, sort, order }) => [label, sort, order]),
    ).toEqual([
      ['Newest added', 'createdAt', 'desc'],
      ['Oldest first', 'createdAt', 'asc'],
      ['Most worn', 'wearCount', 'desc'],
      ['Least worn', 'wearCount', 'asc'],
      ['Recently worn', 'lastWornAt', 'desc'],
      ['Not worn for longest', 'lastWornAt', 'asc'],
      ['Name A to Z', 'name', 'asc'],
      ['Name Z to A', 'name', 'desc'],
    ]);
    expect(sortOption('mostWorn').shortLabel).toBe('Most worn');
  });
});

describe('searchTermOf', () => {
  it('trims the term', () => {
    expect(searchTermOf('  linen shirt ')).toBe('linen shirt');
  });

  it('is nothing for an empty or blank box, which the API would refuse', () => {
    expect(searchTermOf('')).toBeUndefined();
    expect(searchTermOf('   ')).toBeUndefined();
  });

  it('is nothing for a term the API would refuse', () => {
    expect(searchTermOf('a'.repeat(61))).toBeUndefined();
    expect(searchTermOf('a'.repeat(60))).toBe('a'.repeat(60));
    expect(searchTermOf('li\u0000nen')).toBeUndefined();
  });
});

describe('toListQuery', () => {
  it('sends nothing for a wardrobe with nothing chosen, so all of them share one cache entry', () => {
    expect(toListQuery(none)).toEqual({});
  });

  it('carries the category, favourites, style, season and trimmed search', () => {
    expect(
      toListQuery({
        ...none,
        category: 'TOP',
        favoritesOnly: true,
        search: ' linen ',
        style: 'CASUAL',
        season: 'SUMMER',
      }),
    ).toEqual({
      category: 'TOP',
      favoritesOnly: true,
      search: 'linen',
      style: 'CASUAL',
      season: 'SUMMER',
    });
  });

  it('leaves the search out rather than send an empty one', () => {
    expect(toListQuery({ ...none, search: '   ' })).not.toHaveProperty(
      'search',
    );
  });

  it('leaves out the sort the API already applies, and sends any other', () => {
    expect(toListQuery({ ...none, sortId: 'newest' })).toEqual({});
    expect(toListQuery({ ...none, sortId: 'longestUnworn' })).toEqual({
      sort: 'lastWornAt',
      order: 'asc',
    });
    expect(toListQuery({ ...none, sortId: 'oldest' })).toEqual({
      sort: 'createdAt',
      order: 'asc',
    });
  });
});

describe('activeFilterCount', () => {
  it('counts the style and the season, and nothing else', () => {
    expect(activeFilterCount(none)).toBe(0);
    const browsing: FindState = {
      ...none,
      category: 'TOP',
      favoritesOnly: true,
    };
    expect(activeFilterCount(browsing)).toBe(0);
    expect(activeFilterCount({ ...none, style: 'FORMAL' })).toBe(1);
    expect(
      activeFilterCount({ ...none, style: 'FORMAL', season: 'WINTER' }),
    ).toBe(2);
  });
});
