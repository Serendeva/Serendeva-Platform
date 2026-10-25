import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { makeStyles, Skeleton, spacing } from '../../../design-system';

/** The quiet rows' shape, shown while the first read is under way. */
export function ActivitySkeleton(): ReactElement {
  const styles = useStyles();
  return (
    <View
      accessible
      accessibilityLabel="Loading your activity"
      accessibilityRole="progressbar"
      style={styles.list}
    >
      {[0, 1, 2, 3, 4].map(index => (
        <View key={index} style={styles.row}>
          <Skeleton width="60%" height={32} radius="sm" />
          <Skeleton width={56} height={12} radius="sm" />
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    list: {
      paddingHorizontal: spacing.lg,
      gap: spacing.lg,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
  }),
);
