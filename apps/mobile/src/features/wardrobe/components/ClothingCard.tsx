import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
// Per-icon import: the package root would bundle every icon, not just this one.
import Heart from 'lucide-react-native/icons/heart';
import {
  Badge,
  Card,
  fonts,
  makeStyles,
  radii,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';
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

const HEART_SIZE = 18;
const HEART_STROKE = 1.5;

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
}: ClothingCardProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const isList = layout === 'list';
  const status = STATUS_LABELS[garment.status];
  // Anything not ready is flagged: failed in the error tone, the rest as work in progress.
  const statusBadge = status ? (
    <Badge
      label={status}
      tone={garment.status === 'FAILED' ? 'error' : 'neutral'}
    />
  ) : null;

  return (
    <Pressable
      onPress={() => onPress(garment)}
      accessibilityRole="button"
      accessibilityLabel={describe(garment)}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Card style={isList ? styles.row : styles.tile}>
        <View style={isList ? styles.rowImage : undefined}>
          {/* The status badge says it; a caption on the picture would say it twice. */}
          <GarmentImage
            garment={garment}
            shape="portrait"
            showStatusText={false}
          />
          {isList || !statusBadge ? null : (
            <View style={styles.status}>{statusBadge}</View>
          )}
          {garment.isFavorite ? (
            <View style={styles.heart}>
              <Heart
                color={colours.text}
                size={HEART_SIZE}
                strokeWidth={HEART_STROKE}
              />
            </View>
          ) : null}
        </View>

        <View style={isList ? styles.rowText : styles.tileText}>
          <Text style={styles.name} numberOfLines={1}>
            {garmentName(garment)}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {categoryLabel(garment.category)}
          </Text>
          {isList
            ? // Rows have no room over the picture, so the status sits with the text.
              (statusBadge ?? (
                <Text style={styles.meta} numberOfLines={1}>
                  {wearSummary(garment.wearCount)}
                </Text>
              ))
            : null}
        </View>
      </Card>
    </Pressable>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    tile: {
      padding: spacing.sm,
      gap: spacing.sm,
    },
    tileText: {
      gap: 2,
      paddingHorizontal: spacing.xs,
      paddingBottom: spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: spacing.sm,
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
      fontFamily: fonts.semiBold,
      color: colours.text,
    },
    meta: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    status: {
      position: 'absolute',
      top: spacing.sm,
      left: spacing.sm,
    },
    heart: {
      position: 'absolute',
      top: spacing.sm,
      right: spacing.sm,
      padding: spacing.xs,
      borderRadius: radii.full,
      // The picture can be any colour, so the heart gets its own ground.
      backgroundColor: colours.surface,
    },
  }),
);
