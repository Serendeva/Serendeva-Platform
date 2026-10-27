import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  EmptyState,
  makeStyles,
  Skeleton,
  spacing,
} from '../../../../design-system';
import { describeOutfitError, useOutfit } from '../../../outfits';
import { OutfitTryOn } from './OutfitTryOn';

const SKELETON_HEIGHT = 160;

interface ChosenOutfitProps {
  readonly outfitId: string;
  readonly onClose: () => void;
  readonly avatarRevision?: string;
  readonly fallbackTitle?: string;
  readonly closeLabel?: string;
}

/** The outfit the person picked on the Outfits tab, ready to put on the avatar. Key it by outfit id. */
export function ChosenOutfit({
  outfitId,
  onClose,
  avatarRevision = '',
  fallbackTitle = 'Your outfit',
  closeLabel = 'Close',
}: ChosenOutfitProps): ReactElement {
  const styles = useStyles();
  const outfit = useOutfit(outfitId);

  return (
    <View style={styles.stack}>
      {outfit.isPending ? (
        <Skeleton height={SKELETON_HEIGHT} radius="lg" />
      ) : outfit.data === null ? (
        <EmptyState
          title="This outfit is no longer available"
          message="It may have been deleted. Choose another outfit to continue."
          actionLabel="Choose another outfit"
          onAction={onClose}
        />
      ) : outfit.data === undefined ? (
        <EmptyState
          title="Couldn’t open that outfit"
          message={describeOutfitError(outfit.error)}
          actionLabel="Try again"
          onAction={() => void outfit.refetch()}
        />
      ) : (
        <OutfitTryOn
          key={`${avatarRevision}:${outfit.data.id}`}
          outfit={outfit.data}
          fallbackTitle={fallbackTitle}
        />
      )}
      <Button title={closeLabel} variant="ghost" onPress={onClose} />
    </View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    stack: {
      gap: spacing.sm,
    },
  }),
);
