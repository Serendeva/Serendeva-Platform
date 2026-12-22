import type { ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { makeStyles, spacing, typography } from '../../../../design-system';
import type { Garment } from '../../types';
import { garmentName } from '../../utils/labels';
import { GarmentImage } from '../GarmentImage';

export interface ShelfItem {
  readonly garment: Garment;
  /** The line under the name, e.g. "Worn 12 times". */
  readonly caption: string;
}

interface GarmentShelfProps {
  readonly title: string;
  /** Plain lines between the title and the shelf, e.g. how many pieces are not worn. */
  readonly summary?: readonly string[];
  readonly items: readonly ShelfItem[];
  readonly testID: string;
  readonly onOpen: (garment: Garment) => void;
}

/** Width of one tile: wide enough to see the piece, narrow enough that the next one peeks in. */
const TILE_WIDTH = 112;

/** A row of garments that scrolls sideways; each opens its own screen. */
export function GarmentShelf({
  title,
  summary = [],
  items,
  testID,
  onOpen,
}: GarmentShelfProps): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {summary.map(line => (
        <Text key={line} style={styles.summary}>
          {line}
        </Text>
      ))}
      <ScrollView
        horizontal
        testID={testID}
        accessibilityRole="list"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.shelf}
      >
        {items.map(({ garment, caption }) => (
          <Pressable
            key={garment.id}
            onPress={() => onOpen(garment)}
            accessibilityRole="button"
            accessibilityLabel={`${garmentName(garment)}, ${caption}`}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
          >
            <GarmentImage
              garment={garment}
              shape="portrait"
              showStatusText={false}
            />
            <Text style={styles.name} numberOfLines={2}>
              {garmentName(garment)}
            </Text>
            <Text style={styles.caption} numberOfLines={1}>
              {caption}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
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
    summary: {
      ...typography.body,
      color: colours.text,
    },
    shelf: {
      gap: spacing.sm,
    },
    tile: {
      width: TILE_WIDTH,
      gap: spacing.xs,
    },
    pressed: {
      opacity: 0.7,
    },
    name: {
      ...typography.bodySmall,
      color: colours.text,
    },
    caption: {
      ...typography.caption,
      color: colours.textSecondary,
    },
  }),
);
