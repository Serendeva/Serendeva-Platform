import { useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Button,
  Chip,
  EmptyState,
  makeStyles,
  Screen,
  ScreenHeader,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import { describeOutfitError, useSavedOutfits } from '../../../outfits';
import type { CalendarEvent } from '../../domain/entities/CalendarEvent';
import { EventSuggestions } from '../components/EventSuggestions';
import {
  OutfitPickRow,
  OutfitPickRowSkeleton,
} from '../components/OutfitPickRow';
import {
  useChangePlan,
  usePlanOutfit,
  useSchedule,
  useUpcomingEvents,
} from '../hooks/useCalendar';
import { addDays, dayKey, parseDayKey } from '../utils/dates';
import { describeCalendarError } from '../utils/errors';
import { dateToPlan, eventDaysInZone } from '../utils/eventDays';

type Props = NativeStackScreenProps<RootStackParamList, 'PlanOutfit'>;

const SKELETON_ROWS = 4;
const CHIP_FORMAT = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
} as const;

function chipLabel(day: string): string {
  return parseDayKey(day).toLocaleDateString('en-GB', CHIP_FORMAT);
}

/**
 * Choosing an outfit for an event, new or in place of the one planned: one of the kept outfits, or
 * one the AI suggests for the event when asked.
 */
export function PlanOutfitScreen({ navigation, route }: Props): ReactElement {
  const { calendarEventId, date: lookedAt } = route.params;
  const styles = useStyles();
  const { colours } = useTheme();
  const today = new Date();
  const events = useUpcomingEvents(today);
  const schedule = useSchedule(today);
  const saved = useSavedOutfits();
  const plan = usePlanOutfit();
  const change = useChangePlan();
  // A second press before the first has redrawn the button as busy must not send a second request.
  const isSending = useRef(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const event = events.data?.find(item => item.id === calendarEventId);
  // Whatever the event has planned now, read fresh: a plan made on another phone turns this into a change.
  const current = schedule.data?.find(
    row => row.calendarEventId === calendarEventId,
  );
  // An event already under way is listed from the days the calendar reads, not from its start.
  const from = dayKey(addDays(today, -2));
  const days = event ? eventDaysInZone(event, from) : [];
  const day =
    pickedDay ??
    (current && days.includes(current.date)
      ? current.date
      : event
        ? dateToPlan(event, lookedAt, from)
        : lookedAt);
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

  const handleSubmit = async () => {
    if (isSending.current || event === undefined) return;
    if (outfitId === null) {
      setNotice('Choose an outfit first.');
      return;
    }
    if (current && current.outfitId === outfitId && current.date === day) {
      navigation.goBack();
      return;
    }
    isSending.current = true;
    setNotice(null);
    // The refusal shown was for the last press: this one gets its own answer.
    plan.reset();
    change.reset();
    const request = {
      outfitId,
      calendarEventId: event.id,
      date: day,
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

  const renderBody = () => {
    if (events.isPending || saved.isPending) {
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
    // Only when there is nothing to show: a failed refresh keeps the events already loaded.
    if (events.data === undefined) {
      return (
        <EmptyState
          title="Couldn’t load your calendar"
          message={describeCalendarError(events.error)}
          actionLabel="Try again"
          onAction={() => void events.refetch()}
        />
      );
    }
    if (event === undefined) {
      return (
        <EmptyState
          title="That event is no longer there."
          message="Go back to your calendar to see what is coming up."
        />
      );
    }
    // Only when there is nothing to show: a failed refresh keeps the outfits already loaded.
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
    return (
      <>
        <FlatList
          data={outfits}
          keyExtractor={outfit => outfit.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.sections}>
              {days.length > 1 ? (
                <DayChoice days={days} chosen={day} onChoose={setPickedDay} />
              ) : null}
              <EventSuggestions
                calendarEventId={event.id}
                hasPlace={event.hasPlace}
                chosenId={outfitId}
                plannedId={current?.outfitId ?? null}
                exclude={savedIds}
                isMatch={occasion => isMatch(event, occasion)}
                onChoose={handlePick}
              />
              <Text style={styles.dayTitle} accessibilityRole="header">
                Your saved outfits
              </Text>
            </View>
          }
          // Suggestions above can still be planned when nothing is kept. Not an EmptyState: its
          // button is black, and the footer's "Plan outfit" is this screen's one primary.
          ListEmptyComponent={
            <View style={styles.none}>
              <Text style={styles.noneTitle}>No saved outfits yet</Text>
              <Text style={styles.noneText}>
                Build a look on the Avatar tab, or keep one of today’s
                suggestions, and it will be here.
              </Text>
              <Button
                title="Build a look"
                variant="secondary"
                size="sm"
                onPress={() => navigation.navigate('Main', { screen: 'TryOn' })}
              />
            </View>
          }
          renderItem={({ item }) => (
            <OutfitPickRow
              outfit={item}
              isSelected={item.id === outfitId}
              isPlannedNow={item.id === current?.outfitId}
              isMatch={isMatch(event, item.occasion)}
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
            ) : undefined
          }
        />
        <View style={styles.footer}>
          {error || notice ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error ? describeCalendarError(error) : notice}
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
        title="Plan outfit"
        subtitle={event?.title}
        onBack={navigation.goBack}
      />
      <View style={styles.body}>{renderBody()}</View>
    </Screen>
  );
}

function isMatch(event: CalendarEvent, occasion: string | null): boolean {
  return event.occasion !== null && event.occasion === occasion;
}

/** "Which day?" for an event that covers several: one chip per day, side by side. */
function DayChoice({
  days,
  chosen,
  onChoose,
}: {
  readonly days: readonly string[];
  readonly chosen: string;
  readonly onChoose: (day: string) => void;
}): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.days}>
      <Text style={styles.dayTitle} accessibilityRole="header">
        Which day?
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.dayChips}
      >
        {days.map(day => (
          <Chip
            key={day}
            label={chipLabel(day)}
            selected={day === chosen}
            onPress={() => onChoose(day)}
          />
        ))}
      </ScrollView>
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
    days: {
      gap: spacing.sm,
    },
    dayTitle: {
      ...typography.label,
      color: colours.textSecondary,
    },
    // Room above and below for the chips' larger touch area.
    dayChips: {
      gap: spacing.sm,
      paddingVertical: spacing.xs,
    },
    none: {
      gap: spacing.sm,
      alignItems: 'flex-start',
    },
    noneTitle: {
      ...typography.body,
      color: colours.text,
    },
    noneText: {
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
