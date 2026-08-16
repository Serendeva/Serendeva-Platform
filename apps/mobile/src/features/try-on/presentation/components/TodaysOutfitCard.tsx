import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Card,
  JobStatus,
  makeStyles,
  Skeleton,
  spacing,
  typography,
} from '../../../../design-system';
import type { TodaysOutfit } from '../../../outfits';
import { OutfitTryOn } from './OutfitTryOn';

const PIECE_WIDTH = 64;
const PIECE_HEIGHT = 80;

interface TodaysOutfitCardProps {
  readonly today: TodaysOutfit;
  readonly avatarRevision?: string;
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

/** Today's best outfit (DESIGN_SYSTEM.md §7.2), or why there is none to show yet. */
export function TodaysOutfitCard({
  today,
  avatarRevision = '',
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
    case 'ready':
      return (
        <OutfitTryOn
          key={`${avatarRevision}:${today.outfit.id}`}
          outfit={today.outfit}
        />
      );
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
