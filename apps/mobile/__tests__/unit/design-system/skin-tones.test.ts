import { updateProfileSchema } from '@serendeva/types';
import { SKIN_TONES } from '../../../src/design-system';

describe('SKIN_TONES', () => {
  it('offers about eight distinct, named tones', () => {
    expect(SKIN_TONES.length).toBeGreaterThanOrEqual(6);
    expect(new Set(SKIN_TONES.map(tone => tone.hex.toLowerCase())).size).toBe(
      SKIN_TONES.length,
    );
    expect(new Set(SKIN_TONES.map(tone => tone.name)).size).toBe(
      SKIN_TONES.length,
    );
  });

  it.each(SKIN_TONES.map(tone => [tone.name, tone.hex] as const))(
    'has %s as a colour the API stores (%s)',
    (_name, hex) => {
      expect(updateProfileSchema.safeParse({ skinTone: hex }).success).toBe(
        true,
      );
    },
  );
});
