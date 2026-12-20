import type { ReactElement } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Card,
  JobStatus,
  makeStyles,
  radii,
  spacing,
  typography,
} from '../../../../design-system';
import type { Outfit } from '../../../outfits';
import { useTryOn } from '../hooks/useTryOn';
import { TRY_ON_UNAVAILABLE_MESSAGE } from '../utils/errors';
import { TryOnScene } from './TryOnScene';

const PIECE_WIDTH = 64;
const PIECE_HEIGHT = 80;
const MAX_PIECES_SHOWN = 4;
const RENDER_ASPECT = 3 / 4;

interface OutfitTryOnProps {
  readonly outfit: Outfit;
  /** The title for an outfit with no name of its own. */
  readonly fallbackTitle?: string;
}

/**
 * An outfit with its pieces and a champagne "Try on" (DESIGN_SYSTEM.md §7.2). Trying it on
 * asks for a render of the avatar in the outfit: while it is made a `JobStatus` shows below the
 * card, and the picture replaces the button once it is there. Key it by outfit id so each outfit
 * keeps its own try-on.
 */
export function OutfitTryOn({
  outfit,
  fallbackTitle = 'Suggested look',
}: OutfitTryOnProps): ReactElement {
  const styles = useStyles();
  const { state, start, checkAgain } = useTryOn(outfit.id);
  const pieceNames = outfit.pieces
    .map(piece => piece.name)
    .filter((name): name is string => name !== null);

  return (
    <View style={styles.stack}>
      <Card style={styles.card}>
        <Text style={styles.title}>{outfit.name ?? fallbackTitle}</Text>
        <View
          accessible
          accessibilityLabel={
            pieceNames.length > 0
              ? `Pieces: ${pieceNames.join(', ')}`
              : 'Pieces from your wardrobe'
          }
          style={styles.pieces}
        >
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
        {state.status !== 'ready' && state.status !== 'unavailable' ? (
          <Button
            title="Try on"
            variant="accent"
            loading={state.status === 'requesting'}
            disabled={state.status === 'rendering'}
            onPress={start}
          />
        ) : null}
      </Card>

      {state.status === 'unavailable' ? (
        <Text style={styles.note}>{TRY_ON_UNAVAILABLE_MESSAGE}</Text>
      ) : null}
      {state.status === 'rendering' ? (
        <JobStatus
          state="processing"
          title="Putting it on your avatar"
          message="This usually takes about 30 seconds."
          action={{ label: 'Check again', onPress: checkAgain }}
        />
      ) : null}
      {state.status === 'failed' ? (
        <JobStatus
          state="failed"
          title="Couldn’t try it on"
          message={state.message}
        />
      ) : null}
      {state.status === 'ready' ? (
        <>
          <Image
            source={{ uri: state.result.previewUrl }}
            style={styles.render}
            resizeMode="cover"
            accessibilityLabel={`Your avatar wearing ${outfit.name ?? 'today’s outfit'}`}
            accessibilityIgnoresInvertColors
          />
          <TryOnScene
            outfitId={outfit.id}
            name={outfit.name ?? fallbackTitle}
          />
        </>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    stack: {
      gap: spacing.md,
    },
    card: {
      gap: spacing.md,
    },
    title: {
      ...typography.heading,
      color: colours.text,
    },
    note: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    pieces: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    piece: {
      width: PIECE_WIDTH,
      height: PIECE_HEIGHT,
      borderRadius: radii.md,
      overflow: 'hidden',
      backgroundColor: colours.surfaceMuted,
    },
    pieceImage: {
      width: '100%',
      height: '100%',
    },
    render: {
      width: '100%',
      aspectRatio: RENDER_ASPECT,
      borderRadius: radii.lg,
      backgroundColor: colours.surfaceMuted,
    },
  }),
);
