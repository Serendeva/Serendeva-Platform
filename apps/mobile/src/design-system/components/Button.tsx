import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  TouchableOpacity,
  Text,
  StyleSheet,
} from 'react-native';
import { colours } from '../tokens/colours';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { typography } from '../tokens/typography';
import { COMPACT_CONTROL_HEIGHT, compactHitSlop } from '../tokens/touch';

interface ButtonProps {
  readonly title: string;
  readonly onPress: () => void;
  readonly variant?: 'primary' | 'secondary';
  readonly disabled?: boolean;
  /** Shows a spinner in place of the title and blocks further presses. */
  readonly loading?: boolean;
  /** `sm` for a button that sits inside a header or toolbar. */
  readonly size?: 'md' | 'sm';
  /** What a screen reader says, when the visible title alone is ambiguous on the screen. */
  readonly accessibilityLabel?: string;
  readonly children?: ReactNode;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  size = 'md',
  accessibilityLabel,
}: ButtonProps) {
  const isSecondary = variant === 'secondary';
  const inactive = disabled || loading;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={inactive}
      hitSlop={size === 'sm' ? compactHitSlop : undefined}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{
        disabled: Boolean(inactive),
        busy: Boolean(loading),
      }}
      style={[
        styles.base,
        size === 'sm' && styles.small,
        isSecondary && styles.secondary,
        inactive && styles.inactive,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={isSecondary ? colours.primary : colours.onPrimary}
        />
      ) : (
        <Text
          style={[
            styles.text,
            size === 'sm' && styles.smallText,
            isSecondary && styles.secondaryText,
          ]}
        >
          {title}
        </Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colours.primary,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  small: {
    minHeight: COMPACT_CONTROL_HEIGHT,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  smallText: {
    fontSize: 12,
  },
  secondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colours.text,
  },
  inactive: {
    opacity: 0.5,
  },
  text: {
    ...typography.label,
    color: colours.onPrimary,
  },
  secondaryText: {
    color: colours.text,
  },
});
