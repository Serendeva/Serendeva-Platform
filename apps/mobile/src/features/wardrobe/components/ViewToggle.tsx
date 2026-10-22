import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  COMPACT_CONTROL_HEIGHT,
  compactHitSlop,
  fonts,
  makeStyles,
  radii,
  spacing,
} from '../../../design-system';
import type { WardrobeLayout } from '../types';

interface ViewToggleProps {
  readonly value: WardrobeLayout;
  readonly onChange: (layout: WardrobeLayout) => void;
}

const OPTIONS: readonly {
  readonly layout: WardrobeLayout;
  readonly label: string;
}[] = [
  { layout: 'grid', label: 'Grid' },
  { layout: 'list', label: 'List' },
];

/** Two-way switch between the grid of tiles and the one-per-row list. */
export function ViewToggle({ value, onChange }: ViewToggleProps): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.track}>
      {OPTIONS.map(({ layout, label }) => {
        const selected = layout === value;
        return (
          <Pressable
            key={layout}
            onPress={() => onChange(layout)}
            accessibilityRole="button"
            accessibilityLabel={`${label} view`}
            accessibilityState={{ selected }}
            hitSlop={compactHitSlop}
            style={[styles.option, selected && styles.selected]}
          >
            <Text style={[styles.label, selected && styles.selectedLabel]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    track: {
      flexDirection: 'row',
      gap: spacing.xs,
      // Room for the options' extra touch area, which a parent would otherwise cut off.
      paddingVertical: compactHitSlop.top,
    },
    option: {
      minHeight: COMPACT_CONTROL_HEIGHT,
      paddingHorizontal: spacing.md,
      justifyContent: 'center',
      borderRadius: radii.full,
      borderWidth: 1,
      borderColor: colours.border,
      backgroundColor: colours.surface,
    },
    selected: {
      backgroundColor: colours.primary,
      borderColor: colours.primary,
    },
    label: {
      color: colours.textSecondary,
      fontSize: 14,
      fontFamily: fonts.semiBold,
    },
    selectedLabel: {
      color: colours.onPrimary,
    },
  }),
);
