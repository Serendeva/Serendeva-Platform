import type { ReactElement } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Card,
  fonts,
  makeStyles,
  radii,
  Skeleton,
  spacing,
  typography,
} from '../../../../design-system';
import type { Outfit } from '../../domain/entities/Outfit';
import { formatMatch, occasionLabel } from '../utils/labels';

/** More than this many pieces would make the thumbnails too small to read. */
const MAX_PIECES_SHOWN = 3;

interface OutfitCardProps {
  readonly outfit: Outfit;
  /** Offers "Try on": opens the outfit on the avatar. */
  readonly onTryOn?: (outfitId: string) => void;
  /** Offers "Save outfit"; left out for an outfit that is already kept. */
  readonly onSave?: (outfitId: string) => void;
  /** True while this outfit's save is in flight. */
  readonly isSaving?: boolean;
  /** Offers "Delete"; for the kept outfits. */
  readonly onDelete?: (outfitId: string) => void;
  /** True while this outfit's deletion is in flight. */
  readonly isDeleting?: boolean;
  readonly onWear: (outfitId: string) => void;
  /** True once this outfit has been marked as worn today. */
  readonly isWorn?: boolean;
  /** True while this outfit's wear is being recorded. */
  readonly isWearing?: boolean;
}

/** One suggested outfit: its pieces, what it is for, how well it matches, and a way to keep it. */
export function OutfitCard({
  outfit,
  onTryOn,
  onSave,
  isSaving = false,
  onDelete,
  isDeleting = false,
  onWear,
  isWorn = false,
  isWearing = false,
}: OutfitCardProps): ReactElement {
  const styles = useStyles();
  const shown = outfit.pieces.slice(0, MAX_PIECES_SHOWN);
  const match = formatMatch(outfit.matchScore);
  const pieceNames = outfit.pieces
    .map(piece => piece.name)
    .filter((name): name is string => name !== null);

  return (
    <Card style={styles.card}>
      <View
        accessible
        accessibilityLabel={
          pieceNames.length > 0
            ? `Pieces: ${pieceNames.join(', ')}`
            : 'Pieces from your wardrobe'
        }
        style={styles.pieces}
      >
        {shown.map(piece => (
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

      <View style={styles.details}>
        <View style={styles.titles}>
          <Text style={styles.name}>{outfit.name ?? 'Suggested look'}</Text>
          {outfit.occasion ? (
            <Text style={styles.occasion}>
              {occasionLabel(outfit.occasion)}
            </Text>
          ) : null}
        </View>
        {match ? (
          <View
            accessible
            accessibilityLabel={`${match} fit match`}
            style={styles.match}
          >
            <Text style={styles.matchValue}>{match}</Text>
            <Text style={styles.matchLabel}>Fit match</Text>
          </View>
        ) : null}
      </View>

      {outfit.reasoning ? (
        <Text style={styles.reasoning} numberOfLines={3}>
          {outfit.reasoning}
        </Text>
      ) : null}

      {onTryOn ? (
        <Button
          title="Try on"
          variant="accent"
          onPress={() => onTryOn(outfit.id)}
        />
      ) : null}
      {onSave ? (
        <Button
          title={outfit.isSaved ? 'Saved' : 'Save outfit'}
          variant="secondary"
          onPress={() => onSave(outfit.id)}
          disabled={outfit.isSaved}
          loading={isSaving}
        />
      ) : null}
      <Button
        title={isWorn ? 'Worn today' : 'I wore this'}
        variant="ghost"
        onPress={() => onWear(outfit.id)}
        disabled={isWorn}
        loading={isWearing}
      />
      {onDelete ? (
        <Button
          title="Delete"
          variant="danger"
          onPress={() => onDelete(outfit.id)}
          loading={isDeleting}
        />
      ) : null}
    </Card>
  );
}

const PIECE_SKELETON_HEIGHT = 96;
const TITLE_SKELETON = { width: '55%', height: 20 } as const;
const MATCH_SKELETON = { width: 56, height: 32 } as const;
const BUTTON_SKELETON_HEIGHT = 44;

/** The card's shape while the suggestions load. */
export function OutfitCardSkeleton(): ReactElement {
  const styles = useStyles();
  return (
    <Card style={styles.card}>
      <View style={styles.pieces}>
        {Array.from({ length: MAX_PIECES_SHOWN }, (_, index) => (
          <View key={index} style={styles.piece}>
            <Skeleton height={PIECE_SKELETON_HEIGHT} radius="md" />
          </View>
        ))}
      </View>
      <View style={styles.details}>
        <Skeleton {...TITLE_SKELETON} radius="sm" />
        <Skeleton {...MATCH_SKELETON} radius="sm" />
      </View>
      <Skeleton height={BUTTON_SKELETON_HEIGHT} radius="lg" />
    </Card>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    card: {
      gap: spacing.md,
    },
    pieces: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    piece: {
      flex: 1,
      aspectRatio: 1,
      borderRadius: radii.md,
      overflow: 'hidden',
      backgroundColor: colours.surfaceMuted,
    },
    pieceImage: {
      width: '100%',
      height: '100%',
    },
    details: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    titles: {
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
    match: {
      alignItems: 'flex-end',
    },
    matchValue: {
      ...typography.h2,
      color: colours.text,
    },
    matchLabel: {
      ...typography.label,
      color: colours.textSecondary,
    },
    reasoning: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
