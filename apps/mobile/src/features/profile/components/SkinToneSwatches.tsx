import type { ReactElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  Chip,
  makeStyles,
  MIN_TOUCH_TARGET,
  radii,
  SKIN_TONES,
  spacing,
  type SkinTone,
} from '../../../design-system';
import { sameTone } from '../utils/profileForm';

interface SkinToneSwatchesProps {
  /** The chosen tone as `#RRGGBB`; null = not set. */
  readonly value: string | null;
  readonly onChange: (tone: string | null) => void;
}

const SWATCH_SIZE = MIN_TOUCH_TARGET;
const CURRENT = 'Current';

/**
 * A row of skin tones to pick one from, and "Not set" to clear it. A saved tone that is not one
 * of ours (set elsewhere) shows first, as "Current", so it is never silently lost.
 */
export function SkinToneSwatches({
  value,
  onChange,
}: SkinToneSwatchesProps): ReactElement {
  const styles = useStyles();
  const isOffered = SKIN_TONES.some(tone => sameTone(tone.hex, value));
  const tones: readonly SkinTone[] =
    value !== null && !isOffered
      ? [{ name: CURRENT, hex: value }, ...SKIN_TONES]
      : SKIN_TONES;

  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {tones.map(tone => {
        const isSelected = sameTone(tone.hex, value);
        return (
          <Pressable
            key={tone.hex}
            onPress={() => onChange(tone.hex)}
            accessibilityRole="radio"
            accessibilityLabel={tone.name}
            accessibilityState={{ checked: isSelected }}
            style={[styles.swatch, isSelected && styles.swatchSelected]}
          >
            <View style={[styles.fill, { backgroundColor: tone.hex }]} />
          </Pressable>
        );
      })}
      <Chip
        label="Not set"
        selected={value === null}
        onPress={() => onChange(null)}
      />
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: spacing.sm,
    },
    swatch: {
      width: SWATCH_SIZE,
      height: SWATCH_SIZE,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colours.border,
    },
    // A thick ring rather than a colour change, so the choice does not rest on colour alone.
    swatchSelected: {
      borderWidth: 3,
      borderColor: colours.text,
    },
    fill: {
      width: SWATCH_SIZE - spacing.md,
      height: SWATCH_SIZE - spacing.md,
      borderRadius: radii.full,
      borderWidth: 1,
      borderColor: colours.borderStrong,
    },
  }),
);
