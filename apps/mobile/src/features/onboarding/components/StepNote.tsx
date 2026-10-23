import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Check from 'lucide-react-native/icons/check';
import {
  makeStyles,
  MIN_TOUCH_TARGET,
  radii,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';

interface StepNoteProps {
  readonly children: string;
}

const ICON_SIZE = 20;
const ICON_STROKE = 2;

/** A tick and one line: "this step is done". */
export function StepNote({ children }: StepNoteProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={children}
      accessibilityLiveRegion="polite"
      style={styles.note}
    >
      <Check color={colours.text} size={ICON_SIZE} strokeWidth={ICON_STROKE} />
      <Text style={styles.text}>{children}</Text>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    note: {
      minHeight: MIN_TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.md,
      backgroundColor: colours.surfaceMuted,
    },
    text: {
      ...typography.body,
      color: colours.text,
      flexShrink: 1,
    },
  }),
);
