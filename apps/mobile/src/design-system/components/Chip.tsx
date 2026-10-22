import { Pressable, StyleSheet, Text } from 'react-native';
import { colours } from '../tokens/colours';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { fonts } from '../tokens/typography';

interface ChipProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly selected?: boolean;
  /** Shown after the label, e.g. how many items the choice contains. */
  readonly count?: number;
  /** `tab` when the chips switch what is shown below them; `button` (default) otherwise. */
  readonly accessibilityRole?: 'button' | 'tab';
}

/** A selectable pill — used for category tabs, filters and single-choice pickers. */
export function Chip({
  label,
  onPress,
  selected = false,
  count,
  accessibilityRole = 'button',
}: ChipProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.selected,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.label, selected && styles.selectedLabel]}>
        {label}
      </Text>
      {count === undefined ? null : (
        <Text style={[styles.count, selected && styles.selectedLabel]}>
          {count}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colours.border,
    backgroundColor: colours.surface,
  },
  selected: {
    backgroundColor: colours.primary,
    borderColor: colours.primary,
  },
  pressed: {
    opacity: 0.7,
  },
  label: {
    color: colours.text,
    fontSize: 14,
    fontFamily: fonts.semiBold,
  },
  count: {
    color: colours.textSecondary,
    fontSize: 12,
  },
  selectedLabel: {
    color: colours.onPrimary,
  },
});
