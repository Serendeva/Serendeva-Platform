import { useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Button,
  EmptyState,
  makeStyles,
  Screen,
  ScreenHeader,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import {
  describeOutfitError,
  useDailyOutfits,
  useSavedOutfits,
} from '../../../outfits';
import {
  OutfitPickRow,
  OutfitPickRowSkeleton,
} from '../components/OutfitPickRow';
import {
  useChangePlan,
  usePlanOutfit,
  useSchedule,
} from '../hooks/useCalendar';
import { dayKey, parseDayKey } from '../utils/dates';
import { describeCalendarError, describeDayPlanError } from '../utils/errors';

type Props = NativeStackScreenProps<RootStackParamList, 'PlanDayOutfit'>;

const SKELETON_ROWS = 4;
const DAY_FORMAT = { weekday: 'long', day: 'numeric', month: 'long' } as const;

/**
 * Choosing the outfit for a day with no event (BL-132): a kept outfit, or for today one of today's
 * suggestions (they are made for today only). One per day: a planned day is changed in place.
 */
export function PlanDayOutfitScreen({
  navigation,
  route,
}: Props): ReactElement {
  const { date } = route.params;
  const styles = useStyles();
  const { colours } = useTheme();
  const today = new Date();
  const isToday = date === dayKey(today);
  const schedule = useSchedule(today);
  const saved = useSavedOutfits();
  const plan = usePlanOutfit();
  const change = useChangePlan();
  // A second press before the first has redrawn the button as busy must not send a second request.
  const isSending = useRef(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Read fresh: a day planned on another phone turns this into a change.
  const current = schedule.data?.find(
    row => row.calendarEventId === null && row.date === date,
  );
  const outfitId = pickedId ?? current?.outfitId ?? null;
  const isPending = plan.isPending || change.isPending;
  const outfits = saved.data?.pages.flatMap(page => page.outfits) ?? [];
  const savedIds = new Set(outfits.map(outfit => outfit.id));
  const error = plan.error ?? change.error;

  const handlePick = (id: string): void => {
    setPickedId(id);
    setNotice(null);
    // A refusal was about the outfit chosen before.
    plan.reset();
    change.reset();
  };

  const handleSubmit = async (): Promise<void> => {
    if (isSending.current) return;
    if (outfitId === null) {
      setNotice('Choose an outfit first.');
      return;
    }
    if (current && current.outfitId === outfitId) {
      navigation.goBack();
      return;
    }
    isSending.current = true;
    setNotice(null);
    const request = {
      outfitId,
      date,
      ...(current && current.notes !== null ? { notes: current.notes } : {}),
    };
    try {
      if (current) await change.mutateAsync({ current, request });
      else await plan.mutateAsync(request);
      navigation.goBack();
    } catch {
      // Shown from the mutation's own error below; the choice stays as it was.
    } finally {
      isSending.current = false;
    }
  };

  const renderBody = (): ReactElement => {
    if (schedule.isPending || saved.isPending) {
      return (
        <View
          accessible
          accessibilityLabel="Loading your outfits"
          accessibilityLiveRegion="polite"
          style={styles.skeletons}
        >
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <OutfitPickRowSkeleton key={index} />
          ))}
        </View>
      );
    }
    // Only when there is nothing to show: a failed refresh keeps the plan already loaded.
    if (schedule.data === undefined) {
      return (
        <EmptyState
          title="Couldn’t load your planned outfits"
          message={describeCalendarError(schedule.error)}
          actionLabel="Try again"
          onAction={() => void schedule.refetch()}
        />
      );
    }
    if (saved.data === undefined) {
      return (
        <EmptyState
          title="Couldn’t load your outfits"
          message={describeOutfitError(saved.error)}
          actionLabel="Try again"
          onAction={() => void saved.refetch()}
        />
      );
    }
    if (outfits.length === 0 && !isToday) {
      return (
        <EmptyState
          title="No saved outfits yet"
          message="Build a look on the Avatar tab, or keep one of today’s suggestions, and it will be here."
          actionLabel="Build a look"
          onAction={() => navigation.navigate('Main', { screen: 'TryOn' })}
        />
      );
    }
    return (
      <>
        <FlatList
          data={outfits}
          keyExtractor={outfit => outfit.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            isToday ? (
              <View style={styles.sections}>
                <TodaysSuggestions
                  chosenId={outfitId}
                  plannedId={current?.outfitId ?? null}
                  exclude={savedIds}
                  onChoose={handlePick}
                />
                <Text style={styles.sectionTitle} accessibilityRole="header">
                  Your saved outfits
                </Text>
                {outfits.length === 0 ? (
                  <Text style={styles.none}>
                    No saved outfits yet. Outfits you keep will be here.
                  </Text>
                ) : null}
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <OutfitPickRow
              outfit={item}
              isSelected={item.id === outfitId}
              isPlannedNow={item.id === current?.outfitId}
              isMatch={false}
              onPress={() => handlePick(item.id)}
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
            ) : null
          }
        />
        <View style={styles.footer}>
          {error || notice ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error ? describeDayPlanError(error) : notice}
            </Text>
          ) : null}
          <Button
            title={current ? 'Change outfit' : 'Plan outfit'}
            onPress={() => void handleSubmit()}
            loading={isPending}
          />
        </View>
      </>
    );
  };

  return (
    <Screen>
      <ScreenHeader
        title="Outfit for this day"
        subtitle={parseDayKey(date).toLocaleDateString('en-GB', DAY_FORMAT)}
        onBack={navigation.goBack}
      />
      <View style={styles.body}>{renderBody()}</View>
    </Screen>
  );
}

/**
 * Today's suggestions, to plan one as they are. Mounted only for today, so planning another day
 * never asks for them (asking can start a run, which counts against the daily limit).
 */
function TodaysSuggestions({
  chosenId,
  plannedId,
  exclude,
  onChoose,
}: {
  readonly chosenId: string | null;
  readonly plannedId: string | null;
  /** Outfits already listed as kept, so none is listed twice. */
  readonly exclude: ReadonlySet<string>;
  readonly onChoose: (outfitId: string) => void;
}): ReactElement | null {
  const styles = useStyles();
  const daily = useDailyOutfits();

  const title = (
    <Text style={styles.sectionTitle} accessibilityRole="header">
      Today’s suggestions
    </Text>
  );
  if (daily.isPending) {
    return (
      <View style={styles.section}>
        {title}
        <OutfitPickRowSkeleton />
      </View>
    );
  }
  // Kept outfits still work when the suggestions do not: say so and go on.
  if (daily.data === undefined) {
    return (
      <View style={styles.section}>
        {title}
        <Text style={styles.none}>{describeOutfitError(daily.error)}</Text>
      </View>
    );
  }
  if (daily.data.status === 'generating') {
    return (
      <View style={styles.section}>
        {title}
        <Text style={styles.none} accessibilityLiveRegion="polite">
          Today’s suggestions are still being made. They will show here when
          they are ready.
        </Text>
      </View>
    );
  }
  const outfits = daily.data.outfits.filter(outfit => !exclude.has(outfit.id));
  if (outfits.length === 0) return null;
  return (
    <View style={styles.section}>
      {title}
      {outfits.map(outfit => (
        <OutfitPickRow
          key={outfit.id}
          outfit={outfit}
          isSelected={outfit.id === chosenId}
          isPlannedNow={outfit.id === plannedId}
          isMatch={false}
          onPress={() => onChoose(outfit.id)}
        />
      ))}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    body: {
      flex: 1,
    },
    skeletons: {
      padding: spacing.lg,
      gap: spacing.sm,
    },
    list: {
      padding: spacing.lg,
      gap: spacing.sm,
    },
    sections: {
      gap: spacing.md,
      paddingBottom: spacing.sm,
    },
    section: {
      gap: spacing.sm,
    },
    sectionTitle: {
      ...typography.label,
      color: colours.textSecondary,
    },
    none: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    footer: {
      gap: spacing.sm,
      padding: spacing.lg,
      borderTopWidth: 1,
      borderTopColor: colours.border,
      backgroundColor: colours.background,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
