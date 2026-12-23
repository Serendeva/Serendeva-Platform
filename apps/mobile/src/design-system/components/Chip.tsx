import type { ReactElement, Ref } from 'react';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, type ViewInstance } from 'react-native';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { fonts } from '../tokens/typography';
import { COMPACT_CONTROL_HEIGHT, compactHitSlop } from '../tokens/touch';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

interface ChipProps {
  readonly label: string;
  /** A Lucide icon before the label; it takes the label's colour. */
  readonly icon?: LucideIcon;
  readonly onPress: () => void;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  /** Shown after the label, e.g. how many items the choice contains. */
  readonly count?: number;
  /** `tab` when the chips switch what is shown below them; `button` (default) otherwise. */
  readonly accessibilityRole?: 'button' | 'tab';
  /** What a screen reader says instead of the label (and count), e.g. "Sort: Newest". */
  readonly accessibilityLabel?: string;
  /** The chip's view, e.g. to return a screen reader's focus to it. */
  readonly ref?: Ref<ViewInstance>;
}

const ICON_SIZE = 16;
const ICON_STROKE = 1.5;

/** A selectable pill — used for category tabs, filters and single-choice pickers. */
export function Chip({
  label,
  icon: Icon,
  onPress,
  selected = false,
  disabled = false,
  count,
  accessibilityRole = 'button',
  accessibilityLabel,
  ref,
}: ChipProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={
        accessibilityLabel ??
        (count === undefined ? label : `${label}, ${count}`)
      }
      accessibilityState={{ selected, disabled }}
      hitSlop={compactHitSlop}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.selected,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {Icon ? (
        <Icon
          color={selected ? colours.onPrimary : colours.text}
          size={ICON_SIZE}
          strokeWidth={ICON_STROKE}
        />
      ) : null}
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

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    disabled: { opacity: 0.5 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: COMPACT_CONTROL_HEIGHT,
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
      fontFamily: fonts.regular,
    },
    selectedLabel: {
      color: colours.onPrimary,
    },
  }),
);
