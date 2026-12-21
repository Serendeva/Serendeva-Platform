import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  makeStyles,
  radii,
  spacing,
  typography,
} from '../../../../design-system';
import { barSummary, type BarRow } from '../../utils/insights';

interface BarListProps {
  readonly title: string;
  readonly rows: readonly BarRow[];
  readonly testID: string;
}

/**
 * A ranked list with a bar behind each count. Every row is one element for a screen reader
 * ("Tops, 5 pieces"), so the numbers are the real content and the bar is only a picture of
 * them; no chart library, and no colour to tell apart (DESIGN_SYSTEM.md §3.1: direct labels).
 */
export function BarList({
  title,
  rows,
  testID,
}: BarListProps): ReactElement | null {
  const styles = useStyles();
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      <View testID={testID} accessibilityRole="list" style={styles.list}>
        {rows.map(row => (
          <View
            key={row.key}
            accessible
            accessibilityLabel={barSummary(row)}
            style={styles.row}
          >
            <View style={styles.words}>
              <Text style={styles.name}>{row.label}</Text>
              <Text style={styles.count}>{row.count}</Text>
            </View>
            <View style={styles.track}>
              <View
                testID="bar-fill"
                style={[
                  styles.fill,
                  { width: `${Math.round(row.share * 100)}%` },
                ]}
              />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    section: {
      gap: spacing.sm,
    },
    title: {
      ...typography.label,
      color: colours.textSecondary,
    },
    list: {
      gap: spacing.md,
    },
    row: {
      gap: spacing.xs,
    },
    words: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    name: {
      ...typography.bodySmall,
      color: colours.text,
      flexShrink: 1,
    },
    count: {
      ...typography.bodySmall,
      color: colours.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    track: {
      height: spacing.sm,
      borderRadius: radii.full,
      backgroundColor: colours.surfaceMuted,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      minWidth: spacing.xs,
      borderRadius: radii.full,
      backgroundColor: colours.text,
    },
  }),
);
