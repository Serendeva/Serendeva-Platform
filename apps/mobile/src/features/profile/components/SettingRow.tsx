import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import {
  makeStyles,
  MIN_TOUCH_TARGET,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';

interface SettingRowProps {
  readonly label: string;
  /** The current state, shown before the chevron; null while it is not known. */
  readonly value?: string | null;
  readonly onPress: () => void;
  readonly isBusy?: boolean;
}

const CHEVRON_SIZE = 20;
const CHEVRON_STROKE = 1.5;

/** One line of a settings group: what it is, how it is set, and a chevron to change it. */
export function SettingRow({
  label,
  value = null,
  onPress,
  isBusy = false,
}: SettingRowProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityState={{ busy: isBusy }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.label}>{label}</Text>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      <ChevronRight
        color={colours.textSecondary}
        size={CHEVRON_SIZE}
        strokeWidth={CHEVRON_STROKE}
      />
    </Pressable>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      minHeight: MIN_TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    pressed: {
      opacity: 0.7,
    },
    label: {
      ...typography.body,
      color: colours.text,
      flex: 1,
    },
    value: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
