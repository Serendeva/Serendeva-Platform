import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colours, spacing, typography } from '../../../design-system';
import type { Garment } from '../types';
import {
  categoryLabel,
  garmentName,
  STATUS_LABELS,
  wearSummary,
} from '../utils/labels';
import { GarmentImage } from './GarmentImage';

interface ClothingCardProps {
  readonly garment: Garment;
  readonly onPress: (garment: Garment) => void;
  /** `grid`: picture above the text, for two-up tiles. `list`: picture beside it, one per row. */
  readonly layout?: 'grid' | 'list';
}

/** Everything a screen reader needs about the garment in one phrase, since the card is one button. */
function describe(garment: Garment): string {
  return [
    garmentName(garment),
    categoryLabel(garment.category),
    STATUS_LABELS[garment.status],
    garment.isFavorite ? 'favourite' : null,
  ]
    .filter(Boolean)
    .join(', ');
}

export function ClothingCard({
  garment,
  onPress,
  layout = 'grid',
}: ClothingCardProps) {
  const isList = layout === 'list';

  return (
    <Pressable
      onPress={() => onPress(garment)}
      accessibilityRole="button"
      accessibilityLabel={describe(garment)}
      style={({ pressed }) => [
        isList ? styles.row : styles.tile,
        pressed && styles.pressed,
      ]}
    >
      <View style={isList ? styles.rowImage : undefined}>
        <GarmentImage garment={garment} />
        {garment.isFavorite ? (
          <Text style={[styles.heart, isList && styles.heartSmall]}>♥</Text>
        ) : null}
      </View>

      <View style={isList ? styles.rowText : styles.tileText}>
        <Text style={styles.name} numberOfLines={1}>
          {garmentName(garment)}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {categoryLabel(garment.category)}
        </Text>
        {isList ? (
          <Text style={styles.meta} numberOfLines={1}>
            {STATUS_LABELS[garment.status] ?? wearSummary(garment.wearCount)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
  },
  tileText: {
    paddingTop: spacing.sm,
    gap: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  rowImage: {
    width: 72,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  pressed: {
    opacity: 0.7,
  },
  name: {
    ...typography.body,
    fontWeight: '600',
    color: colours.text,
  },
  meta: {
    ...typography.caption,
    color: colours.textSecondary,
  },
  heart: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    fontSize: 18,
    color: colours.primary,
  },
  heartSmall: {
    top: spacing.xs,
    right: spacing.xs,
    fontSize: 14,
  },
});
