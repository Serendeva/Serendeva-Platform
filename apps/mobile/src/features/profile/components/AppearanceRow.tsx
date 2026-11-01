import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Chip,
  makeStyles,
  spacing,
  typography,
  type AppearancePreference,
} from '../../../design-system';

interface AppearanceRowProps {
  readonly value: AppearancePreference;
  readonly onChange: (preference: AppearancePreference) => void;
}

const OPTIONS: readonly { value: AppearancePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Light, dark, or whatever the phone is set to. */
export function AppearanceRow({
  value,
  onChange,
}: AppearanceRowProps): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={styles.label}>Appearance</Text>
      <View style={styles.options}>
        {OPTIONS.map(option => (
          <Chip
            key={option.value}
            label={option.label}
            selected={value === option.value}
            onPress={() => onChange(option.value)}
          />
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      gap: spacing.sm,
    },
    label: {
      ...typography.body,
      color: colours.text,
    },
    options: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
  }),
);
