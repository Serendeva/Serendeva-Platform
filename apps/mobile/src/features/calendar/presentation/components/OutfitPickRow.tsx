import type { ReactElement } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Check from 'lucide-react-native/icons/check';
import {
  Badge,
  fonts,
  makeStyles,
  MIN_TOUCH_TARGET,
  radii,
  Skeleton,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import { occasionLabel, type Outfit } from '../../../outfits';

interface OutfitPickRowProps {
  readonly outfit: Outfit;
  readonly isSelected: boolean;
  /** The outfit already planned for the event: tagged "Planned now" when changing it. */
  readonly isPlannedNow: boolean;
  /** Made for the same kind of occasion as the event. */
  readonly isMatch: boolean;
  readonly onPress: () => void;
}

/** More than this many pieces would make the thumbnails too small to read. */
const MAX_PIECES_SHOWN = 3;
const PIECE_SIZE = 40;
const ROW_MIN_HEIGHT = 72;
const CHECK_SIZE = 16;
const CHECK_STROKE = 2;

function pieceCount(count: number): string {
  return count === 1 ? '1 piece' : `${count} pieces`;
}

/** One kept outfit in the picker: a choice that shows it is chosen by a border and a tick, not colour alone. */
export function OutfitPickRow({
  outfit,
  isSelected,
  isPlannedNow,
  isMatch,
  onPress,
}: OutfitPickRowProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const name = outfit.name ?? 'Suggested look';
  const label = [
    name,
    outfit.occasion ? occasionLabel(outfit.occasion) : null,
    pieceCount(outfit.pieces.length),
    isMatch ? 'matches this event' : null,
    isPlannedNow ? 'planned now' : null,
  ]
    .filter(part => part !== null)
    .join(', ');

  return (
    <Pressable
      onPress={onPress}
      testID="outfit-pick-row"
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected: isSelected }}
      style={({ pressed }) => [
        styles.row,
        isSelected && styles.selected,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.pieces}>
        {outfit.pieces.slice(0, MAX_PIECES_SHOWN).map(piece => (
          <View key={piece.id} style={styles.piece}>
            {piece.thumbnailUrl ? (
              <Image
                source={{ uri: piece.thumbnailUrl }}
                style={styles.pieceImage}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
              />
            ) : null}
          </View>
        ))}
      </View>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {outfit.occasion ? (
          <Text style={styles.occasion}>{occasionLabel(outfit.occasion)}</Text>
        ) : null}
        {isMatch || isPlannedNow ? (
          <View style={styles.badges}>
            {isMatch ? (
              <Badge label="Matches this event" tone="neutral" />
            ) : null}
            {isPlannedNow ? <Badge label="Planned now" /> : null}
          </View>
        ) : null}
      </View>
      {isSelected ? (
        <View style={styles.check}>
          <Check
            color={colours.onPrimary}
            size={CHECK_SIZE}
            strokeWidth={CHECK_STROKE}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

/** The row's shape while the outfits load. */
export function OutfitPickRowSkeleton(): ReactElement {
  return <Skeleton height={ROW_MIN_HEIGHT} radius="lg" />;
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: Math.max(ROW_MIN_HEIGHT, MIN_TOUCH_TARGET),
      padding: spacing.sm,
      borderRadius: radii.lg,
      borderWidth: 2,
      borderColor: colours.border,
      backgroundColor: colours.surface,
    },
    selected: {
      borderColor: colours.primary,
    },
    pressed: {
      opacity: 0.7,
    },
    pieces: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    piece: {
      width: PIECE_SIZE,
      height: PIECE_SIZE,
      borderRadius: radii.md,
      overflow: 'hidden',
      backgroundColor: colours.surfaceMuted,
    },
    pieceImage: {
      width: '100%',
      height: '100%',
    },
    text: {
      flex: 1,
      gap: spacing.xs / 2,
    },
    name: {
      ...typography.body,
      fontFamily: fonts.semiBold,
      color: colours.text,
    },
    occasion: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    badges: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    check: {
      width: PIECE_SIZE / 2 + spacing.xs,
      height: PIECE_SIZE / 2 + spacing.xs,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colours.primary,
    },
  }),
);
