import { useState, type Ref, type ReactElement } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { fonts, typography } from '../tokens/typography';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

interface InputProps extends Omit<TextInputProps, 'style'> {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  /** Shown above the field and announced as its accessible name. */
  readonly label?: string;
  /** Shown below the field; also turns its border red. */
  readonly error?: string;
  readonly ref?: Ref<TextInputInstance>;
}

export function Input({
  label,
  error,
  secureTextEntry,
  ref,
  ...textInputProps
}: InputProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  // Password fields start hidden and can be revealed, so a typo is fixable without retyping.
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.box, error ? styles.boxError : null]}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={colours.textSecondary}
          {...textInputProps}
          secureTextEntry={secureTextEntry && !revealed}
          style={styles.input}
        />
        {secureTextEntry ? (
          <Pressable
            onPress={() => setRevealed(current => !current)}
            accessibilityRole="button"
            accessibilityLabel={
              revealed
                ? `Hide ${label ?? 'password'}`
                : `Show ${label ?? 'password'}`
            }
            hitSlop={spacing.sm}
            style={styles.toggle}
          >
            <Text style={styles.toggleText}>{revealed ? 'Hide' : 'Show'}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text
          style={styles.error}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    field: {
      gap: spacing.xs,
    },
    label: {
      ...typography.label,
      color: colours.textSecondary,
    },
    box: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colours.surface,
      borderWidth: 1,
      borderColor: colours.borderStrong,
      borderRadius: radii.md,
    },
    boxError: {
      borderColor: colours.error,
    },
    input: {
      flex: 1,
      color: colours.text,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      fontFamily: fonts.regular,
      fontSize: 16,
      minHeight: 48,
    },
    toggle: {
      paddingHorizontal: spacing.md,
    },
    toggleText: {
      color: colours.primary,
      fontFamily: fonts.semiBold,
      fontSize: 14,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
