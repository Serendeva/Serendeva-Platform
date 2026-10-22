import { colours } from '../../../../src/design-system';
import {
  categoryLabel,
  formatDate,
  garmentName,
  readableTextOn,
  wearSummary,
} from '../../../../src/features/wardrobe/utils/labels';

describe('wardrobe labels', () => {
  it('names an item that has no name yet', () => {
    expect(garmentName({ name: 'Blue Oxford Shirt' })).toBe(
      'Blue Oxford Shirt',
    );
    expect(garmentName({ name: null })).toBe('Untitled item');
  });

  it('labels a category, including one not detected yet', () => {
    expect(categoryLabel('FOOTWEAR')).toBe('Footwear');
    expect(categoryLabel(null)).toBe('Uncategorised');
  });

  it.each([
    [0, 'Not worn yet'],
    [1, 'Worn once'],
    [2, 'Worn 2 times'],
    [40, 'Worn 40 times'],
  ])('summarises a wear count of %i as "%s"', (count, expected) => {
    expect(wearSummary(count)).toBe(expected);
  });

  it('formats a date, and says so when there is none', () => {
    expect(formatDate(null)).toBe('Never');
    expect(formatDate('2026-07-01T12:00:00Z')).toMatch(/2026/);
  });

  it.each([
    ['#F2F0EB', colours.text], // off-white linen: dark text
    ['#EDEDED', colours.text],
    ['#C8A96E', colours.text], // champagne
    ['#1C1C1C', colours.surface], // black tee: light text
    ['#1F2A44', colours.surface],
    ['#5A3A22', colours.surface],
  ])('picks readable text for a %s swatch', (background, expected) => {
    expect(readableTextOn(background)).toBe(expected);
  });
});
