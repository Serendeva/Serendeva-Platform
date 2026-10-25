import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { makeStyles, Skeleton, spacing } from '../../../../design-system';

/** The page's shape (three tiles, a shelf, a ranked list) while the first read is under way. */
export function InsightsSkeleton(): ReactElement {
  const styles = useStyles();
  return (
    <View
      accessible
      accessibilityLabel="Loading your insights"
      accessibilityRole="progressbar"
      style={styles.page}
    >
      <View style={styles.tiles}>
        {[0, 1, 2].map(index => (
          <View key={index} style={styles.tile}>
            <Skeleton width="100%" height={88} />
          </View>
        ))}
      </View>
      <Skeleton width={96} height={12} radius="sm" />
      <View style={styles.shelf}>
        {[0, 1, 2].map(index => (
          <Skeleton key={index} width={112} height={140} />
        ))}
      </View>
      <Skeleton width={96} height={12} radius="sm" />
      {[0, 1, 2, 3].map(index => (
        <Skeleton key={index} width="100%" height={32} radius="sm" />
      ))}
    </View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    page: {
      paddingHorizontal: spacing.lg,
      gap: spacing.md,
    },
    tiles: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    tile: {
      flex: 1,
    },
    shelf: {
      flexDirection: 'row',
      gap: spacing.sm,
      overflow: 'hidden',
    },
  }),
);
