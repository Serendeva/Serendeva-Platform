import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  Card,
  makeStyles,
  spacing,
  typography,
} from '../../../../design-system';
import { summarize, type BodyMetrics } from '../../domain/entities/BodyMetrics';

interface MeasurementsSummaryProps {
  readonly metrics: BodyMetrics;
}

/** The saved measurements on one line, to confirm before an avatar is made from them. */
export function MeasurementsSummary({
  metrics,
}: MeasurementsSummaryProps): ReactElement {
  const styles = useStyles();
  return (
    <Card style={styles.card}>
      <Text style={styles.title}>Your measurements</Text>
      <Text style={styles.values}>{summarize(metrics)}</Text>
    </Card>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    card: {
      gap: spacing.xs,
    },
    title: {
      ...typography.label,
      color: colours.textSecondary,
    },
    values: {
      ...typography.body,
      color: colours.text,
    },
  }),
);
