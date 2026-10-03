import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colours, radii, spacing } from '../../../design-system';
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
export function ViewToggle({ value, onChange }: ViewToggleProps) {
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

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colours.border,
    backgroundColor: colours.surface,
    overflow: 'hidden',
  },
  option: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  selected: {
    backgroundColor: colours.primary,
  },
  label: {
    color: colours.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  selectedLabel: {
    color: colours.onPrimary,
  },
});
