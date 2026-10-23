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
}

/** The outfit the person picked on the Outfits tab, ready to put on the avatar. Key it by outfit id. */
export function ChosenOutfit({
  outfitId,
  onClose,
}: ChosenOutfitProps): ReactElement {
  const styles = useStyles();
  const outfit = useOutfit(outfitId);

  return (
    <View style={styles.stack}>
      {outfit.isPending ? (
        <Skeleton height={SKELETON_HEIGHT} radius="lg" />
      ) : outfit.data === undefined ? (
        <EmptyState
          title="Couldn’t open that outfit"
          message={describeOutfitError(outfit.error)}
          actionLabel="Try again"
          onAction={() => void outfit.refetch()}
        />
      ) : (
        <OutfitTryOn outfit={outfit.data} fallbackTitle="Your outfit" />
      )}
      <Button title="Close" variant="ghost" onPress={onClose} />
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
