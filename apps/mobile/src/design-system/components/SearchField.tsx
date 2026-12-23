import { useRef, useState, type ReactElement } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
// Per-icon imports: the package root would bundle every icon, not just these.
import Search from 'lucide-react-native/icons/search';
import X from 'lucide-react-native/icons/x';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { typography } from '../tokens/typography';
import { MIN_TOUCH_TARGET } from '../tokens/touch';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

interface SearchFieldProps {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  /** The field's accessible name. A search box has no visible label, so it is required. */
  readonly accessibilityLabel: string;
  readonly placeholder?: string;
  /** The most characters the field takes. */
  readonly maxLength?: number;
  readonly disabled?: boolean;
}

const ICON_SIZE = 20;
const ICON_STROKE = 1.5;
const CLEAR_ICON_SIZE = 18;
// The border sits inside the box, so the focused one (2 px, DESIGN_SYSTEM.md §5.1) takes a pixel
// back from the padding: the text stays where it was.
const BORDER_REST = 1;
const BORDER_FOCUS = 2;

/**
 * A one-line search box: a search icon, the text, and a clear control once there is text. The
 * caller decides when to search (typically after a pause, so each key press is not a request).
 */
export function SearchField({
  value,
  onChangeText,
  accessibilityLabel,
  placeholder,
  maxLength,
  disabled = false,
}: SearchFieldProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const input = useRef<TextInputInstance>(null);
  const [isFocused, setIsFocused] = useState(false);

  const handleClear = (): void => {
    onChangeText('');
    // Ready for the next word without another tap on the field.
    input.current?.focus();
  };

  return (
    <View
      style={[
        styles.box,
        isFocused && styles.boxFocused,
        disabled && styles.boxDisabled,
      ]}
    >
      <Search
        color={colours.textSecondary}
        size={ICON_SIZE}
        strokeWidth={ICON_STROKE}
      />
      <TextInput
        ref={input}
        value={value}
        onChangeText={onChangeText}
        accessibilityLabel={accessibilityLabel}
        placeholder={placeholder}
        placeholderTextColor={colours.textSecondary}
        maxLength={maxLength}
        editable={!disabled}
        returnKeyType="search"
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        autoCapitalize="none"
        autoCorrect={false}
        // The clear control below is the same on both platforms; iOS's own would double it.
        clearButtonMode="never"
        style={styles.input}
      />
      {value.length > 0 && !disabled ? (
        <Pressable
          onPress={handleClear}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
        >
          <X
            color={colours.textSecondary}
            size={CLEAR_ICON_SIZE}
            strokeWidth={ICON_STROKE}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    box: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingLeft: spacing.md,
      minHeight: MIN_TOUCH_TARGET + spacing.xs,
      backgroundColor: colours.surface,
      borderWidth: BORDER_REST,
      borderColor: colours.borderStrong,
      borderRadius: radii.md,
    },
    boxFocused: {
      borderWidth: BORDER_FOCUS,
      borderColor: colours.text,
      paddingLeft: spacing.md - (BORDER_FOCUS - BORDER_REST),
    },
    boxDisabled: {
      opacity: 0.5,
    },
    input: {
      flex: 1,
      color: colours.text,
      fontFamily: typography.body.fontFamily,
      fontSize: typography.body.fontSize,
      paddingVertical: spacing.sm,
    },
    clear: {
      minWidth: MIN_TOUCH_TARGET,
      minHeight: MIN_TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.6,
    },
  }),
);
