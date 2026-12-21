import type { WardrobeAnalysis } from '../../../../src/features/wardrobe/types';
import {
  barSummary,
  categoryBars,
  insightsView,
  notWornLines,
  pieceCount,
  preparingNote,
  styleBars,
} from '../../../../src/features/wardrobe/utils/insights';

function analysis(overrides: Partial<WardrobeAnalysis> = {}): WardrobeAnalysis {
  return {
    totalCount: 12,
    readyCount: 10,
    favoriteCount: 3,
    wornLast30Days: 6,
    neverWornCount: 2,
    unwornForDays30: 4,
    byCategory: {},
    byStyle: {},
    mostWorn: [],
    forgotten: [],
    ...overrides,
  };
}

describe('pieceCount', () => {
  it('says piece once and pieces otherwise', () => {
    expect(pieceCount(0)).toBe('0 pieces');
    expect(pieceCount(1)).toBe('1 piece');
    expect(pieceCount(5)).toBe('5 pieces');
  });
});

describe('categoryBars', () => {
  it('ranks the most pieces first, with each bar as a share of the longest', () => {
    const rows = categoryBars({ BOTTOM: 3, TOP: 6, DRESS: 1 });

    expect(rows.map(row => [row.label, row.count, row.share])).toEqual([
      ['Tops', 6, 1],
      ['Bottoms', 3, 0.5],
      ['Dresses', 1, 1 / 6],
    ]);
  });

  it('names pieces the AI has not sorted, and puts them after an equal count', () => {
    const rows = categoryBars({ UNCATEGORIZED: 2, TOP: 2, BOTTOM: 2 });

    expect(rows.map(row => row.label)).toEqual([
      'Bottoms',
      'Tops',
      'Not sorted yet',
    ]);
  });

  it('leaves out a category with nothing in it, and has no rows for an empty wardrobe', () => {
    expect(categoryBars({ TOP: 0, BOTTOM: 4 }).map(row => row.label)).toEqual([
      'Bottoms',
    ]);
    expect(categoryBars({})).toEqual([]);
  });
});

describe('styleBars', () => {
  it('uses the style names, and "No style yet" for pieces without one', () => {
    const rows = styleBars({
      CASUAL: 7,
      SMART_CASUAL: 1,
      UNSTYLED: 2,
    });

    expect(rows.map(row => row.label)).toEqual([
      'Casual',
      'No style yet',
      'Smart casual',
    ]);
  });
});

describe('barSummary', () => {
  it('reads a row as one phrase, in the singular for one piece', () => {
    const [tops, shoes] = categoryBars({ TOP: 5, FOOTWEAR: 1 });
    if (!tops || !shoes) throw new Error('rows are missing');

    expect(barSummary(tops)).toBe('Tops, 5 pieces');
    expect(barSummary(shoes)).toBe('Footwear, 1 piece');
  });
});

describe('insightsView', () => {
  it('is empty with no pieces at all', () => {
    expect(insightsView(analysis({ totalCount: 0, readyCount: 0 }))).toBe(
      'empty',
    );
  });

  it('is preparing when pieces exist but none is ready', () => {
    expect(insightsView(analysis({ totalCount: 3, readyCount: 0 }))).toBe(
      'preparing',
    );
  });

  it('shows the insights once one piece is ready', () => {
    expect(insightsView(analysis())).toBe('ready');
  });
});

describe('notWornLines', () => {
  it('counts what has sat unworn and what was never worn, each in its own line', () => {
    expect(notWornLines(analysis())).toEqual([
      '4 pieces not worn in 30 days',
      '2 never worn',
    ]);
  });

  it('uses the singular and leaves out a line that would say zero', () => {
    expect(
      notWornLines(analysis({ unwornForDays30: 1, neverWornCount: 0 })),
    ).toEqual(['1 piece not worn in 30 days']);
    expect(
      notWornLines(analysis({ unwornForDays30: 0, neverWornCount: 0 })),
    ).toEqual([]);
  });
});

describe('preparingNote', () => {
  it('is only there when some pieces are not ready, and counts them', () => {
    expect(preparingNote(analysis({ totalCount: 10 }))).toBeNull();
    expect(preparingNote(analysis({ totalCount: 12 }))).toBe(
      '2 pieces are still being prepared or couldn’t be processed, so they aren’t counted.',
    );
    expect(preparingNote(analysis({ totalCount: 11 }))).toBe(
      '1 piece is still being prepared or couldn’t be processed, so it isn’t counted.',
    );
  });
});
