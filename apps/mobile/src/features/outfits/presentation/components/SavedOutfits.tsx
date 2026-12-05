import { useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  EmptyState,
  makeStyles,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import {
  useDeleteOutfit,
  useSavedOutfits,
  useWearOutfit,
} from '../hooks/useOutfits';
import { describeOutfitError } from '../utils/errors';
import { OutfitCard, OutfitCardSkeleton } from './OutfitCard';

const SKELETON_CARDS = 2;

/** The outfits the person kept: wear one again, or delete it. */
interface SavedOutfitsProps {
  readonly onTryOn: (outfitId: string) => void;
}

export function SavedOutfits({ onTryOn }: SavedOutfitsProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const saved = useSavedOutfits();
  const remove = useDeleteOutfit();
  const wear = useWearOutfit();
  const [isPulling, setIsPulling] = useState(false);

  const outfits = saved.data?.pages.flatMap(page => page.outfits) ?? [];

  const handleRefresh = async () => {
    setIsPulling(true);
    await saved.refetch();
    setIsPulling(false);
  };

  const handleDelete = (outfitId: string) => {
    Alert.alert(
      'Delete this outfit?',
      'It will be removed from your saved outfits, with its try-on pictures. Your garments stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => remove.mutate(outfitId),
        },
      ],
    );
  };

  if (saved.isPending) {
    return (
      <View
        accessible
        accessibilityLabel="Loading saved outfits"
        accessibilityLiveRegion="polite"
        style={styles.skeletons}
      >
        {Array.from({ length: SKELETON_CARDS }, (_, index) => (
          <OutfitCardSkeleton key={index} />
        ))}
      </View>
    );
  }

  // Only when there is nothing to show: a failed refresh keeps the outfits already loaded.
  if (saved.data === undefined) {
    return (
      <EmptyState
        title="Couldn’t load your saved outfits"
        message={describeOutfitError(saved.error)}
        actionLabel="Try again"
        onAction={() => void handleRefresh()}
      />
    );
  }

  if (outfits.length === 0) {
    return (
      <EmptyState
        title="Nothing saved yet"
        message="Save an outfit you like from the suggestions and it will be here."
      />
    );
  }

  const error = remove.error ?? wear.error;
  return (
    <FlatList
      testID="saved-outfits-list"
      data={outfits}
      keyExtractor={outfit => outfit.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {describeOutfitError(error)}
          </Text>
        ) : undefined
      }
      renderItem={({ item }) => (
        <OutfitCard
          outfit={item}
          onTryOn={onTryOn}
          onDelete={handleDelete}
          isDeleting={remove.isPending && remove.variables === item.id}
          onWear={wear.wear}
          isWorn={wear.wornIds.has(item.id)}
          isWearing={wear.pendingId === item.id}
        />
      )}
      // Load the next page a screen-height before the end, so scrolling rarely waits.
      onEndReachedThreshold={1}
      onEndReached={() => {
        if (saved.hasNextPage && !saved.isFetchingNextPage) {
          void saved.fetchNextPage();
        }
      }}
      ListFooterComponent={
        saved.isFetchingNextPage ? (
          <ActivityIndicator color={colours.text} />
        ) : undefined
      }
      refreshControl={
        <RefreshControl
          refreshing={isPulling}
          onRefresh={() => void handleRefresh()}
          tintColor={colours.text}
        />
      }
    />
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    skeletons: {
      padding: spacing.lg,
      gap: spacing.md,
    },
    list: {
      padding: spacing.lg,
      paddingTop: spacing.sm,
      gap: spacing.md,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
