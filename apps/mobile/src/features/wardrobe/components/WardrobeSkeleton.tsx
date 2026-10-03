import { StyleSheet, View } from 'react-native';
import { colours, radii, spacing } from '../../../design-system';
import type { WardrobeLayout } from '../types';

interface WardrobeSkeletonProps {
  readonly layout: WardrobeLayout;
}

const PLACEHOLDERS = [0, 1, 2, 3, 4, 5];

/** Grey stand-ins in the shape of the content, shown while the wardrobe is first loading. */
export function WardrobeSkeleton({ layout }: WardrobeSkeletonProps) {
  return (
    <View
      style={layout === 'grid' ? styles.grid : styles.list}
      accessibilityLabel="Loading your wardrobe"
      accessibilityRole="progressbar"
    >
      {PLACEHOLDERS.map(index =>
        layout === 'grid' ? (
          <View key={index} style={styles.tile}>
            <View style={styles.tileImage} />
            <View style={[styles.line, styles.lineWide]} />
            <View style={[styles.line, styles.lineNarrow]} />
          </View>
        ) : (
          <View key={index} style={styles.row}>
            <View style={styles.rowImage} />
            <View style={styles.rowText}>
              <View style={[styles.line, styles.lineWide]} />
              <View style={[styles.line, styles.lineNarrow]} />
            </View>
          </View>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  list: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  tile: {
    // Two per row, allowing for the gap between them.
    width: '47%',
    gap: spacing.sm,
  },
  tileImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radii.md,
    backgroundColor: colours.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  rowImage: {
    width: 72,
    height: 72,
    borderRadius: radii.md,
    backgroundColor: colours.surface,
  },
  rowText: {
    flex: 1,
    gap: spacing.sm,
  },
  line: {
    height: 12,
    borderRadius: radii.sm,
    backgroundColor: colours.surface,
  },
  lineWide: {
    width: '80%',
  },
  lineNarrow: {
    width: '45%',
  },
});
