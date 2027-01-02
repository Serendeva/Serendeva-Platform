import { type ReactNode, type ReactElement } from 'react';
import {
  ActivityIndicator,
  TouchableOpacity,
  Text,
  StyleSheet,
} from 'react-native';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { typography } from '../tokens/typography';
import { COMPACT_CONTROL_HEIGHT, compactHitSlop } from '../tokens/touch';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

interface ButtonProps {
  readonly title: string;
  readonly onPress: () => void;
  /**
   * `primary` is the one black action; `secondary` is outlined; `ghost` is text only (a quiet
   * "Not now"); `danger` is a ghost in the error colour for destructive actions; `accent` is the
   * champagne-filled "Try on", the one allowed accent fill (DESIGN_SYSTEM.md §7.2).
   */
  readonly variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
  readonly disabled?: boolean;
  /** Shows a spinner in place of the title and blocks further presses. */
  readonly loading?: boolean;
  /** `sm` for a button that sits inside a header or toolbar. */
  readonly size?: 'md' | 'sm';
  /** What a screen reader says, when the visible title alone is ambiguous on the screen. */
  readonly accessibilityLabel?: string;
  /** For the end-to-end journeys (`.maestro/`), where the title alone is ambiguous. */
  readonly testID?: string;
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
  testID,
}: ButtonProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const isSecondary = variant === 'secondary';
  const isGhost = variant === 'ghost' || variant === 'danger';
  const isAccent = variant === 'accent';
  const inactive = disabled || loading;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={inactive}
      hitSlop={size === 'sm' ? compactHitSlop : undefined}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      testID={testID}
      accessibilityState={{
        disabled: Boolean(inactive),
        busy: Boolean(loading),
      }}
      style={[
        styles.base,
        size === 'sm' && styles.small,
        isSecondary && styles.secondary,
        isGhost && styles.ghost,
        isAccent && styles.accent,
        inactive && styles.inactive,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={
            variant === 'danger'
              ? colours.error
              : isSecondary || isGhost || isAccent
                ? colours.text
                : colours.onPrimary
          }
        />
      ) : (
        <Text
          style={[
            styles.text,
            size === 'sm' && styles.smallText,
            (isSecondary || isGhost || isAccent) && styles.secondaryText,
            variant === 'danger' && styles.dangerText,
          ]}
        >
          {title}
        </Text>
      )}
    </TouchableOpacity>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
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
    ghost: {
      backgroundColor: 'transparent',
    },
    accent: {
      backgroundColor: colours.accent,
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
    dangerText: {
      color: colours.error,
    },
  }),
);
