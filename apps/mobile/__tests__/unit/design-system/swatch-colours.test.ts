import {
  dislikedColorsSchema,
  MAX_DISLIKED_COLORS,
  parsePreferenceValues,
} from '@serendeva/types';
import { SWATCH_COLOURS } from '../../../src/design-system';

describe('SWATCH_COLOURS', () => {
  it('offers about a dozen distinct, named colours that fit the avoid-list limit', () => {
    expect(SWATCH_COLOURS).toHaveLength(MAX_DISLIKED_COLORS);
    expect(new Set(SWATCH_COLOURS.map(colour => colour.hex)).size).toBe(
      SWATCH_COLOURS.length,
    );
    expect(new Set(SWATCH_COLOURS.map(colour => colour.name)).size).toBe(
      SWATCH_COLOURS.length,
    );
  });

  it('writes every colour in the upper-case form the API stores', () => {
    for (const { hex } of SWATCH_COLOURS) {
      expect(hex).toBe(hex.toUpperCase());
    }
  });

  it.each(SWATCH_COLOURS.map(colour => [colour.name, colour.hex] as const))(
    'has %s as a colour the API accepts (%s)',
    (_name, hex) => {
      expect(dislikedColorsSchema.safeParse([hex]).success).toBe(true);
      expect(parsePreferenceValues({ dislikedColors: [hex] })).toEqual({
        dislikedColors: [hex],
      });
    },
  );

  it('all together are still one valid list', () => {
    expect(
      dislikedColorsSchema.safeParse(SWATCH_COLOURS.map(colour => colour.hex))
        .success,
    ).toBe(true);
  });
});
