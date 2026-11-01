import type { ReactElement } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import {
  makeStyles,
  MIN_TOUCH_TARGET,
  radii,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';

interface DateTimeFieldProps {
  /** Shown above the field and announced as its accessible name. */
  readonly label: string;
  readonly value: Date;
  readonly mode: 'date' | 'time';
  readonly onChange: (value: Date) => void;
  readonly testID?: string;
}

function formatValue(value: Date, mode: 'date' | 'time'): string {
  return mode === 'date'
    ? value.toLocaleDateString(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : value.toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      });
}

/**
 * A date or a time, chosen with the phone's own picker. iOS shows its compact control in place;
 * Android opens its dialog when the field is pressed (the two platforms offer different pickers).
 */
export function DateTimeField({
  label,
  value,
  mode,
  onChange,
  testID,
}: DateTimeFieldProps): ReactElement {
  const styles = useStyles();
  const { isDark } = useTheme();

  const handleOpenAndroid = () =>
    DateTimePickerAndroid.open({
      value,
      mode,
      is24Hour: true,
      onChange: (event, picked) => {
        if (event.type === 'set' && picked) onChange(picked);
      },
    });

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {Platform.OS === 'ios' ? (
        <View style={styles.iosPicker}>
          <DateTimePicker
            testID={testID}
            accessibilityLabel={label}
            value={value}
            mode={mode}
            display="compact"
            themeVariant={isDark ? 'dark' : 'light'}
            onChange={(_event, picked) => {
              if (picked) onChange(picked);
            }}
          />
        </View>
      ) : (
        <Pressable
          testID={testID}
          onPress={handleOpenAndroid}
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${formatValue(value, mode)}`}
          style={styles.box}
        >
          <Text style={styles.value}>{formatValue(value, mode)}</Text>
        </Pressable>
      )}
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
    iosPicker: {
      alignItems: 'flex-start',
      minHeight: MIN_TOUCH_TARGET,
      justifyContent: 'center',
    },
    box: {
      minHeight: MIN_TOUCH_TARGET,
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colours.border,
      backgroundColor: colours.surface,
    },
    value: {
      ...typography.body,
      color: colours.text,
    },
  }),
);
