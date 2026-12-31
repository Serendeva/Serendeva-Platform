import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { makeStyles, spacing, Stat } from '../../../design-system';

export interface StatFigure {
  readonly label: string;
  /** null while loading or when it could not be read: shown as a dash. */
  readonly value: string | null;
  /** Makes the stat a button, e.g. to open what it counts. */
  readonly onPress?: () => void;
}

/** A row of the kit's `Stat` tiles, e.g. how many items are in the wardrobe. */
export function StatsRow({
  stats,
}: {
  readonly stats: readonly StatFigure[];
}): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      {stats.map(stat => (
        <Stat
          key={stat.label}
          label={stat.label}
          value={stat.value}
          onPress={stat.onPress}
        />
      ))}
    </View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
  }),
);
