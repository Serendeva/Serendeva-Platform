import { useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Check from 'lucide-react-native/icons/check';
import {
  MAX_DISLIKED_COLORS,
  MAX_PREFERRED_STYLES,
  type GarmentStyle,
} from '@serendeva/types';
import {
  Chip,
  compactHitSlop,
  makeStyles,
  MIN_TOUCH_TARGET,
  radii,
  spacing,
  SWATCH_COLOURS,
  typography,
  type SwatchColour,
} from '../../../design-system';
import { readableTextOn, STYLE_LABELS, STYLES } from '../../wardrobe';
import {
  sameColour,
  toggleColour,
  toggleStyle,
  type PreferencesDraft,
} from '../utils/preferencesDraft';

interface StylePickerProps {
  readonly draft: PreferencesDraft;
  readonly onChange: (next: PreferencesDraft) => void;
}

const SWATCH_SIZE = MIN_TOUCH_TARGET;
const CELL_WIDTH = MIN_TOUCH_TARGET + spacing.lg;
const TICK_SIZE = 20;
const TICK_STROKE = 2;

/**
 * The two choices that shape the daily suggestions: styles to like (a few chips) and colours to
 * avoid (a grid of named swatches). One component for the Profile screen and the first-run flow.
 * A colour saved elsewhere that is not one of ours is shown too, so saving never drops it.
 */
export function StylePicker({
  draft,
  onChange,
}: StylePickerProps): ReactElement {
  const styles = useStyles();
  // Which list was tapped while full, so the note appears under the one that is.
  const [fullList, setFullList] = useState<'styles' | 'colours' | null>(null);

  const offered: readonly SwatchColour[] = [
    ...SWATCH_COLOURS,
    ...draft.colours
      .filter(
        hex => !SWATCH_COLOURS.some(colour => sameColour(colour.hex, hex)),
      )
      .map(hex => ({ name: `Other colour ${hex.toUpperCase()}`, hex })),
  ];

  const handleStyle = (style: GarmentStyle): void => {
    const next = toggleStyle(draft.styles, style);
    setFullList(next === draft.styles ? 'styles' : null);
    onChange({ ...draft, styles: next });
  };

  const handleColour = (hex: string): void => {
    const next = toggleColour(draft.colours, hex);
    setFullList(next === draft.colours ? 'colours' : null);
    onChange({ ...draft, colours: next });
  };

  return (
    <View style={styles.root}>
      <View style={styles.section}>
        <Text style={styles.heading} accessibilityRole="header">
          Styles you like
        </Text>
        <Text style={styles.note}>
          Choose any that feel like you. Your suggestions lean towards them.
        </Text>
        <View style={styles.chips}>
          {STYLES.map(style => (
            <Chip
              key={style}
              label={STYLE_LABELS[style]}
              selected={draft.styles.includes(style)}
              onPress={() => handleStyle(style)}
            />
          ))}
        </View>
        {fullList === 'styles' ? (
          <Text style={styles.limit} accessibilityLiveRegion="polite">
            {`You can choose up to ${MAX_PREFERRED_STYLES} styles.`}
          </Text>
        ) : null}
      </View>

      <View style={styles.section}>
        <Text style={styles.heading} accessibilityRole="header">
          Colours to avoid
        </Text>
        <Text style={styles.note}>Suggestions steer away from these.</Text>
        <View style={styles.swatches}>
          {offered.map(colour => {
            const isSelected = draft.colours.some(hex =>
              sameColour(hex, colour.hex),
            );
            return (
              <Pressable
                key={colour.hex}
                onPress={() => handleColour(colour.hex)}
                accessibilityRole="checkbox"
                accessibilityLabel={colour.name}
                accessibilityState={{ checked: isSelected }}
                style={styles.cell}
              >
                <View
                  style={[styles.swatch, isSelected && styles.swatchSelected]}
                >
                  <View style={[styles.fill, { backgroundColor: colour.hex }]}>
                    {isSelected ? (
                      <View testID={`swatch-tick-${colour.name}`}>
                        <Check
                          color={readableTextOn(colour.hex)}
                          size={TICK_SIZE}
                          strokeWidth={TICK_STROKE}
                        />
                      </View>
                    ) : null}
                  </View>
                </View>
                <Text style={styles.caption} numberOfLines={1}>
                  {colour.name.startsWith('Other') ? 'Other' : colour.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {fullList === 'colours' ? (
          <Text style={styles.limit} accessibilityLiveRegion="polite">
            {`You can avoid up to ${MAX_DISLIKED_COLORS} colours.`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    root: {
      gap: spacing.lg,
    },
    section: {
      gap: spacing.sm,
    },
    heading: {
      ...typography.label,
      color: colours.textSecondary,
    },
    note: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      // Room for the chips' extra touch area above the first row and below the last.
      paddingVertical: compactHitSlop.top,
    },
    swatches: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    cell: {
      width: CELL_WIDTH,
      alignItems: 'center',
      gap: spacing.xs,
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
    // A thicker ring as well as the tick, so the choice never rests on one cue.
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
      alignItems: 'center',
      justifyContent: 'center',
    },
    caption: {
      ...typography.caption,
      color: colours.textSecondary,
    },
    limit: {
      ...typography.caption,
      color: colours.textSecondary,
    },
  }),
);
