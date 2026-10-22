import type { ReactElement } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Card,
  JobStatus,
  makeStyles,
  radii,
  Skeleton,
  spacing,
  typography,
} from '../../../../design-system';
import type { TodaysOutfit } from '../../../outfits';

const PIECE_WIDTH = 64;
const PIECE_HEIGHT = 80;
const MAX_PIECES_SHOWN = 4;

interface TodaysOutfitCardProps {
  readonly today: TodaysOutfit;
  readonly onRetry: () => void;
  readonly onOpenWardrobe: () => void;
}

/** A quiet two-line status for the card while there is no outfit to show. */
function Notice({
  title,
  message,
  action,
}: {
  readonly title: string;
  readonly message: string;
  readonly action?: { readonly label: string; readonly onPress: () => void };
}): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.notice}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {action ? (
        <Button
          title={action.label}
          variant="secondary"
          size="sm"
          onPress={action.onPress}
        />
      ) : null}
    </View>
  );
}

/**
 * Today's best outfit with a champagne "Try on" (DESIGN_SYSTEM.md §7.2). The API cannot dress an
 * avatar yet (`POST /avatar/try-on` has no contract), so the button is shown inactive and says
 * why, rather than pretending to fit anything.
 */
export function TodaysOutfitCard({
  today,
  onRetry,
  onOpenWardrobe,
}: TodaysOutfitCardProps): ReactElement {
  const styles = useStyles();
  switch (today.status) {
    case 'loading':
      return (
        <Card style={styles.card}>
          <View
            accessible
            accessibilityLabel="Loading today’s outfit"
            accessibilityLiveRegion="polite"
            style={styles.pieces}
          >
            {[0, 1, 2].map(index => (
              <Skeleton
                key={index}
                width={PIECE_WIDTH}
                height={PIECE_HEIGHT}
                radius="md"
              />
            ))}
          </View>
        </Card>
      );
    case 'generating':
      return (
        <JobStatus
          state="processing"
          title="Today’s outfit"
          message="Choosing from your wardrobe. This can take a minute."
        />
      );
    case 'none':
      return (
        <Card style={styles.card}>
          <Notice
            title="No outfit for today yet"
            message="Add a few pieces to your wardrobe and we’ll suggest what to wear."
            action={{ label: 'Open wardrobe', onPress: onOpenWardrobe }}
          />
        </Card>
      );
    case 'error':
      return (
        <Card style={styles.card}>
          <Notice
            title="Couldn’t load today’s outfit"
            message={today.message}
            action={{ label: 'Try again', onPress: onRetry }}
          />
        </Card>
      );
    case 'ready': {
      const { outfit } = today;
      const pieceNames = outfit.pieces
        .map(piece => piece.name)
        .filter((name): name is string => name !== null);
      return (
        <Card style={styles.card}>
          <Text style={styles.title}>{outfit.name ?? 'Suggested look'}</Text>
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
          <Button title="Try on" variant="accent" disabled onPress={() => {}} />
          <Text style={styles.message}>
            Try on is coming soon: dressing your avatar in an outfit is still
            being built.
          </Text>
        </Card>
      );
    }
  }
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
    notice: {
      gap: spacing.sm,
      alignItems: 'flex-start',
    },
    title: {
      ...typography.heading,
      color: colours.text,
    },
    message: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
