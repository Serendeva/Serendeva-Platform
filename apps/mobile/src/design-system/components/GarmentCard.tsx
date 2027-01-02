import type { ReactElement, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
// Per-icon import: the package root would bundle every icon, not just this one.
import Heart from 'lucide-react-native/icons/heart';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { fonts, typography } from '../tokens/typography';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';
import { Badge } from './Badge';
import { Card } from './Card';

/** Work still to do on the garment, in a word ("Analysing"); `error` when it went wrong. */
export interface GarmentCardStatus {
  readonly label: string;
  readonly tone: 'neutral' | 'error';
}

export interface GarmentCardProps {
  readonly name: string;
  /** One quiet line under the name, e.g. the category. */
  readonly meta: string;
  /** The 4:5 picture (or its placeholder); the card does not know where garments come from. */
  readonly image: ReactNode;
  /** Shown as a badge; leave it out for a garment that is ready. */
  readonly status?: GarmentCardStatus | null;
  /** A heart on the picture, and "favourite" in what is spoken. */
  readonly isFavorite?: boolean;
  /** A list row's third line when there is no status, e.g. "Worn 12 times". */
  readonly detail?: string;
  /** `grid`: picture above the text, for two-up tiles. `list`: picture beside it, one per row. */
  readonly layout?: 'grid' | 'list';
  readonly onPress: () => void;
}

const HEART_SIZE = 18;
const HEART_STROKE = 1.5;
const LIST_IMAGE_WIDTH = 72;

/**
 * A garment tile (DESIGN_SYSTEM.md §5.1): a `Card` with the 4:5 picture, the name in Inter 600
 * 16/24 and one `bodySmall` line beneath it. The whole card is one button whose label says
 * everything the picture and badges show, so a screen reader hears it in one phrase.
 */
export function GarmentCard({
  name,
  meta,
  image,
  status = null,
  isFavorite = false,
  detail,
  layout = 'grid',
  onPress,
}: GarmentCardProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const isList = layout === 'list';
  const spoken = [name, meta, status?.label, isFavorite ? 'favourite' : null]
    .filter(Boolean)
    .join(', ');
  const statusBadge = status ? (
    <Badge label={status.label} tone={status.tone} />
  ) : null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Card style={isList ? styles.row : styles.tile}>
        <View style={isList ? styles.rowImage : undefined}>
          {image}
          {isList || !statusBadge ? null : (
            <View style={styles.status}>{statusBadge}</View>
          )}
          {isFavorite ? (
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
            {name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
          {isList
            ? // Rows have no room over the picture, so the status sits with the text.
              (statusBadge ??
              (detail ? (
                <Text style={styles.meta} numberOfLines={1}>
                  {detail}
                </Text>
              ) : null))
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
      width: LIST_IMAGE_WIDTH,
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
