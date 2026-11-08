import type { ReactElement } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Card, makeStyles, radii, spacing } from '../../../design-system';
import type { WardrobeLayout } from '../types';
import { GRID_GAP, SIDE_PADDING, gridTileWidth } from '../utils/layout';

interface WardrobeSkeletonProps {
  readonly layout: WardrobeLayout;
}

const PLACEHOLDERS = [0, 1, 2, 3, 4, 5];

/** Stand-ins in the shape of the cards, shown while the wardrobe is first loading. */
export function WardrobeSkeleton({
  layout,
}: WardrobeSkeletonProps): ReactElement {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const isGrid = layout === 'grid';

  return (
    <View
      style={isGrid ? styles.grid : styles.list}
      accessibilityLabel="Loading your wardrobe"
      accessibilityRole="progressbar"
    >
      {PLACEHOLDERS.map(index =>
        isGrid ? (
          <Card
            key={index}
            style={[styles.tile, { width: gridTileWidth(width) }]}
          >
            <View style={styles.tileImage} />
            <View style={styles.tileText}>
              <View style={[styles.line, styles.lineWide]} />
              <View style={[styles.line, styles.lineNarrow]} />
            </View>
          </Card>
        ) : (
          <Card key={index} style={styles.row}>
            <View style={styles.rowImage} />
            <View style={styles.rowText}>
              <View style={[styles.line, styles.lineWide]} />
              <View style={[styles.line, styles.lineNarrow]} />
            </View>
          </Card>
        ),
      )}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: SIDE_PADDING,
      gap: GRID_GAP,
    },
    list: {
      paddingHorizontal: SIDE_PADDING,
      gap: GRID_GAP,
    },
    tile: {
      padding: spacing.sm,
      gap: spacing.sm,
    },
    tileImage: {
      width: '100%',
      aspectRatio: 4 / 5,
      borderRadius: radii.md,
      backgroundColor: colours.surfaceMuted,
    },
    tileText: {
      gap: spacing.sm,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: spacing.sm,
      gap: spacing.md,
    },
    rowImage: {
      width: 72,
      aspectRatio: 4 / 5,
      borderRadius: radii.md,
      backgroundColor: colours.surfaceMuted,
    },
    rowText: {
      flex: 1,
      gap: spacing.sm,
    },
    line: {
      height: 12,
      borderRadius: radii.sm,
      backgroundColor: colours.surfaceMuted,
    },
    lineWide: {
      width: '80%',
    },
    lineNarrow: {
      width: '45%',
    },
  }),
);
