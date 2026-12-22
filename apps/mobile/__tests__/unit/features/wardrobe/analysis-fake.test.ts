import type { Garment } from '../../../../src/features/wardrobe/types';
import { analyseWardrobe, wearOutfit } from '../../../helpers/backend-analysis';

const NOW = Date.parse('2026-10-25T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function garment(id: string, overrides: Partial<Garment> = {}): Garment {
  return {
    id,
    name: id,
    category: 'TOP',
    style: 'CASUAL',
    primaryColor: null,
    processedImageUrl: null,
    thumbnailUrl: null,
    wearCount: 0,
    lastWornAt: null,
    isFavorite: false,
    status: 'READY',
    ...overrides,
  };
}

const worn = (id: string, wearCount: number, daysAgo: number): Garment =>
  garment(id, {
    wearCount,
    lastWornAt: new Date(NOW - daysAgo * DAY_MS).toISOString(),
  });

// The fake stands in for the API in every insights test, so it must keep the API's own rules.
describe('the fake backend’s closet insights', () => {
  it('counts a garment last worn exactly 30 days ago as worn, and not forgotten', () => {
    const result = analyseWardrobe(
      [worn('edge', 1, 30), worn('past', 1, 31)],
      NOW,
    );

    expect(result.wornLast30Days).toBe(1);
    expect(result.unwornForDays30).toBe(1);
    expect(result.forgotten.map(g => g.id)).toEqual(['past']);
  });

  it('counts only totalCount for garments that are not ready', () => {
    const result = analyseWardrobe(
      [
        garment('ok', { isFavorite: true }),
        garment('busy', { status: 'PROCESSING', isFavorite: true }),
        garment('broken', { status: 'FAILED' }),
      ],
      NOW,
    );

    expect(result).toMatchObject({
      totalCount: 3,
      readyCount: 1,
      favoriteCount: 1,
      neverWornCount: 1,
      byCategory: { TOP: 1 },
    });
  });

  it('puts unclassified garments in the UNCATEGORIZED and UNSTYLED buckets', () => {
    const result = analyseWardrobe(
      [garment('plain', { category: null, style: null })],
      NOW,
    );

    expect(result.byCategory).toEqual({ UNCATEGORIZED: 1 });
    expect(result.byStyle).toEqual({ UNSTYLED: 1 });
  });

  it('lists the forgotten never-worn first (oldest upload first), then the longest unworn, at most 10', () => {
    // Newest first, like the fake's wardrobe: `old` was uploaded before `fresh`.
    const pieces = [
      garment('fresh'),
      garment('old'),
      worn('stale-40', 2, 40),
      worn('stale-60', 2, 60),
    ];

    expect(analyseWardrobe(pieces, NOW).forgotten.map(g => g.id)).toEqual([
      'old',
      'fresh',
      'stale-60',
      'stale-40',
    ]);
    const many = Array.from({ length: 12 }, (_unused, i) => garment(`n${i}`));
    expect(analyseWardrobe(many, NOW).forgotten).toHaveLength(10);
  });

  it('ranks the most worn by wear count, then the latest wear, and keeps five', () => {
    const result = analyseWardrobe(
      [
        worn('a', 5, 10),
        worn('b', 5, 2),
        worn('c', 9, 20),
        worn('d', 1, 1),
        worn('e', 2, 1),
        worn('f', 3, 1),
        garment('never'),
      ],
      NOW,
    );

    expect(result.mostWorn.map(g => g.id)).toEqual(['c', 'b', 'a', 'f', 'e']);
  });
});

// The wear route counts an outfit once per UTC day and answers a repeat with the first entry.
describe('the fake backend’s wear route', () => {
  const pieces = [garment('top'), garment('bottom'), garment('other')];
  const ids = ['top', 'bottom', 'ghost'];

  it('counts a wear on each of the outfit’s garments that exists', () => {
    const { garments, created } = wearOutfit(
      new Set(),
      pieces,
      'out_1',
      ids,
      NOW,
    );

    expect(created).toBe(true);
    expect(garments.map(g => g.wearCount)).toEqual([1, 1, 0]);
    expect(garments[0]?.lastWornAt).toBe(new Date(NOW).toISOString());
  });

  it('counts nothing more for a retry or a double tap on the same day', () => {
    const worn = new Set<string>();
    const first = wearOutfit(worn, pieces, 'out_1', ids, NOW);
    const again = wearOutfit(worn, first.garments, 'out_1', ids, NOW + 60_000);

    expect(again.created).toBe(false);
    expect(again.garments).toBe(first.garments);
  });

  it('counts a different outfit, or the same one on the next UTC day', () => {
    const worn = new Set<string>();
    const first = wearOutfit(worn, pieces, 'out_1', ids, NOW);
    const other = wearOutfit(worn, first.garments, 'out_2', ids, NOW);
    const nextDay = wearOutfit(
      worn,
      other.garments,
      'out_1',
      ids,
      NOW + DAY_MS,
    );

    expect(other.created).toBe(true);
    expect(nextDay.created).toBe(true);
    expect(nextDay.garments.map(g => g.wearCount)).toEqual([3, 3, 0]);
  });
});
