import { useMemo, useState, type ReactElement } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Chip,
  EmptyState,
  JobStatus,
  makeStyles,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import { OutfitCard, OutfitCardSkeleton } from './OutfitCard';
import {
  useDailyOutfits,
  useSaveOutfit,
  useWearOutfit,
} from '../hooks/useOutfits';
import { describeOutfitError, isDailyLimit } from '../utils/errors';
import { occasionLabel } from '../utils/labels';

const SKELETON_CARDS = 2;

/** Today's AI suggestions: choose by occasion, keep one, or say it was worn. */
interface SuggestedOutfitsProps {
  readonly onTryOn: (outfitId: string) => void;
}

export function SuggestedOutfits({
  onTryOn,
}: SuggestedOutfitsProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const daily = useDailyOutfits();
  const save = useSaveOutfit();
  const wear = useWearOutfit();
  // null = every occasion.
  const [occasion, setOccasion] = useState<string | null>(null);
  const [isPulling, setIsPulling] = useState(false);

  const data = daily.data;
  const outfits = useMemo(
    () => (data?.status === 'ready' ? data.outfits : []),
    [data],
  );
  // The chips come from what is there, so none of them can lead to an empty list.
  const occasions = useMemo(
    () => [
      ...new Set(
        outfits.flatMap(outfit => (outfit.occasion ? [outfit.occasion] : [])),
      ),
    ],
    [outfits],
  );
  const visible = occasion
    ? outfits.filter(outfit => outfit.occasion === occasion)
    : outfits;

  const handleRefresh = async () => {
    setIsPulling(true);
    await daily.refetch();
    setIsPulling(false);
  };

  const renderBody = () => {
    if (daily.isPending) {
      return (
        <View
          accessible
          accessibilityLabel="Loading outfits"
          accessibilityLiveRegion="polite"
          style={styles.skeletons}
        >
          {Array.from({ length: SKELETON_CARDS }, (_, index) => (
            <OutfitCardSkeleton key={index} />
          ))}
        </View>
      );
    }

    // Only when there is nothing to show: a failed refresh keeps the suggestions already loaded.
    if (!data) {
      return (
        <EmptyState
          title="Couldn’t load your outfits"
          message={describeOutfitError(daily.error)}
          actionLabel={isDailyLimit(daily.error) ? undefined : 'Try again'}
          onAction={
            isDailyLimit(daily.error) ? undefined : () => void handleRefresh()
          }
        />
      );
    }

    if (data.status === 'generating') {
      return (
        <View style={styles.generating}>
          <JobStatus
            state="processing"
            title="Today’s looks"
            message="Choosing from your wardrobe. This can take a minute."
            action={{
              label: 'Check again',
              onPress: () => void handleRefresh(),
            }}
          />
        </View>
      );
    }

    if (outfits.length === 0) {
      return (
        <EmptyState
          title="No suggestions yet"
          message="Add a few more pieces to your wardrobe and we’ll suggest outfits for you."
          actionLabel="Add garment"
          onAction={() => navigation.navigate('AddClothing')}
        />
      );
    }

    return (
      <FlatList
        testID="outfits-list"
        data={visible}
        keyExtractor={outfit => outfit.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            {occasions.length > 1 ? (
              <View style={styles.chips}>
                <Chip
                  label="All"
                  selected={occasion === null}
                  onPress={() => setOccasion(null)}
                />
                {occasions.map(option => (
                  <Chip
                    key={option}
                    label={occasionLabel(option)}
                    selected={occasion === option}
                    onPress={() => setOccasion(option)}
                  />
                ))}
              </View>
            ) : null}
            {save.isError ? (
              <Text style={styles.error} accessibilityRole="alert">
                {describeOutfitError(save.error)}
              </Text>
            ) : null}
            {wear.error ? (
              <Text style={styles.error} accessibilityRole="alert">
                {describeOutfitError(wear.error)}
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <OutfitCard
            outfit={item}
            onTryOn={onTryOn}
            isSaving={save.isPending && save.variables === item.id}
            onSave={outfitId => {
              if (!save.isPending) save.mutate(outfitId);
            }}
            onWear={wear.wear}
            isWorn={wear.wornIds.has(item.id)}
            isWearing={wear.pendingId === item.id}
          />
        )}
        refreshControl={
          <RefreshControl
            refreshing={isPulling}
            onRefresh={() => void handleRefresh()}
            tintColor={colours.text}
          />
        }
      />
    );
  };

  return <View style={styles.body}>{renderBody()}</View>;
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    body: {
      flex: 1,
    },
    skeletons: {
      padding: spacing.lg,
      gap: spacing.md,
    },
    generating: {
      padding: spacing.lg,
    },
    list: {
      padding: spacing.lg,
      paddingTop: spacing.sm,
      gap: spacing.md,
    },
    listHeader: {
      gap: spacing.sm,
      marginBottom: spacing.xs,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
