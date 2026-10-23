import { describe, expect, it } from 'vitest';
import {
  MAX_DISLIKED_COLORS,
  MAX_PREFERRED_STYLES,
  PREFERENCE_KEY,
  parsePreferenceValues,
  parseStoredPreferences,
  updatePreferencesSchema,
} from '../preferences';

describe('updatePreferencesSchema', () => {
  it('accepts one list on its own', () => {
    expect(updatePreferencesSchema.safeParse({ preferredStyles: ['CASUAL'] }).success).toBe(true);
    expect(updatePreferencesSchema.safeParse({ dislikedColors: ['#FF0000'] }).success).toBe(true);
  });

  it('accepts an empty list (it clears that preference)', () => {
    expect(updatePreferencesSchema.safeParse({ preferredStyles: [] }).success).toBe(true);
  });

  it('rejects a body that sets nothing', () => {
    expect(updatePreferencesSchema.safeParse({}).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(
      updatePreferencesSchema.safeParse({ preferredStyles: ['CASUAL'], favoriteBrands: [] })
        .success,
    ).toBe(false);
  });

  it('rejects a style that is not a garment style', () => {
    expect(updatePreferencesSchema.safeParse({ preferredStyles: ['GOTH'] }).success).toBe(false);
    expect(updatePreferencesSchema.safeParse({ preferredStyles: ['casual'] }).success).toBe(false);
  });

  it('rejects duplicate styles', () => {
    expect(
      updatePreferencesSchema.safeParse({ preferredStyles: ['CASUAL', 'CASUAL'] }).success,
    ).toBe(false);
  });

  it('allows exactly the cap of styles and no more', () => {
    const all = [
      'CASUAL',
      'FORMAL',
      'SMART_CASUAL',
      'SPORTY',
      'TRADITIONAL',
      'STREETWEAR',
      'BOHEMIAN',
      'VINTAGE',
    ];
    expect(MAX_PREFERRED_STYLES).toBe(all.length);
    expect(updatePreferencesSchema.safeParse({ preferredStyles: all }).success).toBe(true);
    expect(updatePreferencesSchema.safeParse({ preferredStyles: [...all, 'CASUAL'] }).success).toBe(
      false,
    );
  });

  it('upper-cases hex colours', () => {
    const parsed = updatePreferencesSchema.parse({ dislikedColors: ['#ff00aa', '#0A0b0C'] });
    expect(parsed.dislikedColors).toEqual(['#FF00AA', '#0A0B0C']);
  });

  it.each(['red', '#fff', '#12345', '#1234567', 'FF0000', '#GG0000', ' #FF0000'])(
    'rejects %j as a colour',
    (colour) => {
      expect(updatePreferencesSchema.safeParse({ dislikedColors: [colour] }).success).toBe(false);
    },
  );

  it('rejects colours that only differ by case (duplicates after normalising)', () => {
    expect(
      updatePreferencesSchema.safeParse({ dislikedColors: ['#ff0000', '#FF0000'] }).success,
    ).toBe(false);
  });

  it('allows exactly the cap of colours and no more', () => {
    const colours = Array.from(
      { length: MAX_DISLIKED_COLORS },
      (_, i) => `#0000${i.toString(16).padStart(2, '0')}`,
    );
    expect(updatePreferencesSchema.safeParse({ dislikedColors: colours }).success).toBe(true);
    expect(
      updatePreferencesSchema.safeParse({ dislikedColors: [...colours, '#ABCDEF'] }).success,
    ).toBe(false);
  });
});

describe('parsePreferenceValues', () => {
  it('keeps valid lists and normalises colours', () => {
    expect(
      parsePreferenceValues({ preferredStyles: ['SPORTY'], dislikedColors: ['#ff0000'] }),
    ).toEqual({ preferredStyles: ['SPORTY'], dislikedColors: ['#FF0000'] });
  });

  it('leaves out a list that is missing or not in the stored shape, never throwing', () => {
    expect(parsePreferenceValues({})).toEqual({});
    expect(parsePreferenceValues({ preferredStyles: 'CASUAL', dislikedColors: [1, 2] })).toEqual(
      {},
    );
    expect(parsePreferenceValues({ preferredStyles: ['NOPE'] })).toEqual({});
    expect(parsePreferenceValues({ preferredStyles: null })).toEqual({});
  });
});

describe('parseStoredPreferences', () => {
  it('maps the two DB keys to the snapshot names and ignores any other key', () => {
    expect(PREFERENCE_KEY).toEqual({
      PREFERRED_STYLES: 'preferred_styles',
      DISLIKED_COLORS: 'disliked_colors',
    });
    expect(
      parseStoredPreferences([
        { key: 'preferred_styles', value: ['CASUAL'] },
        { key: 'disliked_colors', value: ['#abcdef'] },
        { key: 'favorite_brands', value: ['x'] },
      ]),
    ).toEqual({ preferredStyles: ['CASUAL'], dislikedColors: ['#ABCDEF'] });
  });

  it('returns nothing for no rows', () => {
    expect(parseStoredPreferences([])).toEqual({});
  });
});
