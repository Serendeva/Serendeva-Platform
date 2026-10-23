import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { makeStyles, radii, spacing } from '../../../design-system';

interface StepProgressProps {
  /** The step shown, counting from 1. */
  readonly step: number;
  readonly total: number;
}

const BAR_HEIGHT = spacing.xs;

/** A row of bars, one per step, filled up to the current one; "Step 2 of 5" for a screen reader. */
export function StepProgress({ step, total }: StepProgressProps): ReactElement {
  const styles = useStyles();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step} of ${total}`}
      accessibilityValue={{ min: 1, max: total, now: step }}
      style={styles.row}
    >
      {Array.from({ length: total }, (_, index) => (
        <View key={index} style={[styles.bar, index < step && styles.filled]} />
      ))}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: spacing.xs,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
    },
    bar: {
      flex: 1,
      height: BAR_HEIGHT,
      borderRadius: radii.full,
      backgroundColor: colours.surfaceMuted,
    },
    filled: {
      backgroundColor: colours.text,
    },
  }),
);
