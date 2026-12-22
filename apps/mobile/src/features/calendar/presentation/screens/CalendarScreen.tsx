import { useMemo, useRef, useState, type ReactElement } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Plus from 'lucide-react-native/icons/plus';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Button,
  EmptyState,
  makeStyles,
  MIN_TOUCH_TARGET,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import { DayOutfitCard } from '../components/DayOutfitCard';
import { DayStrip } from '../components/DayStrip';
import { EventCard } from '../components/EventCard';
import { GoogleCalendarCard } from '../components/GoogleCalendarCard';
import {
  useRemovePlan,
  useSchedule,
  useUpcomingEvents,
} from '../hooks/useCalendar';
import {
  dayHeading,
  dayKey,
  groupByDay,
  monthAndYear,
  upcomingDays,
} from '../utils/dates';
import { describeCalendarError } from '../utils/errors';

const SKELETON_CARD_HEIGHT = 128;
const DAY_LABEL = { weekday: 'long', day: 'numeric', month: 'long' } as const;
const ADD_ICON_SIZE = 24;
const ADD_ICON_STROKE = 1.5;

export function CalendarScreen(): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const today = new Date();
  const todayKey = dayKey(today);
  const events = useUpcomingEvents(today);
  const schedule = useSchedule(today);
  const remove = useRemovePlan();
  // A second tap on Remove before the first has redrawn the button as busy must not send a second request.
  const isRemoving = useRef(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [isPulling, setIsPulling] = useState(false);

  const days = upcomingDays(today);
  const byDay = useMemo(() => groupByDay(events.data ?? []), [events.data]);
  const eventCounts = useMemo(
    () => new Map([...byDay].map(([key, list]) => [key, list.length])),
    [byDay],
  );

  // An event holds one outfit, on one of its days; it is shown on every day the event is on.
  const plans = useMemo(
    () =>
      new Map(
        (schedule.data ?? []).flatMap(plan =>
          plan.calendarEventId === null ? [] : [[plan.calendarEventId, plan]],
        ),
      ),
    [schedule.data],
  );
  const planState = schedule.isPending
    ? 'loading'
    : schedule.data === undefined
      ? 'failed'
      : 'ready';

  // A refresh that failed after a good read keeps the last plan on screen, and says it may be old.
  const isPlanStale = schedule.isError && schedule.data !== undefined;

  const selected = chosen ?? todayKey;
  const selectedDate = days.find(date => dayKey(date) === selected) ?? today;
  const dayEvents = byDay.get(selected) ?? [];
  // The day's own outfit (no event): one per day.
  const dayPlan = schedule.data?.find(
    plan => plan.calendarEventId === null && plan.date === selected,
  );

  const handleRefresh = async () => {
    setIsPulling(true);
    await Promise.all([events.refetch(), schedule.refetch()]);
    setIsPulling(false);
  };

  const handleRemove = (scheduleId: string) => {
    if (isRemoving.current) return;
    isRemoving.current = true;
    remove.mutate(scheduleId, {
      onSettled: () => {
        isRemoving.current = false;
      },
    });
  };

  const refreshControl = (
    <RefreshControl
      refreshing={isPulling}
      onRefresh={() => void handleRefresh()}
      tintColor={colours.text}
    />
  );
  const planNotice =
    planState === 'failed' || isPlanStale ? (
      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          {isPlanStale
            ? 'Couldn’t refresh your planned outfits. Showing the last update.'
            : 'Couldn’t load your planned outfits'}
        </Text>
        <Button
          title="Try again"
          accessibilityLabel="Retry planned outfits"
          variant="secondary"
          size="sm"
          onPress={() => void schedule.refetch()}
        />
      </View>
    ) : null;
  const removeError = remove.error ? (
    <Text style={styles.error} accessibilityRole="alert">
      {describeCalendarError(remove.error)}
    </Text>
  ) : null;

  // Offered on a day with no events (BL-132); a day planned before an event was added still shows it.
  const dayOutfit =
    dayEvents.length === 0 || dayPlan !== undefined ? (
      <DayOutfitCard
        dayLabel={selectedDate.toLocaleDateString('en-GB', DAY_LABEL)}
        plan={dayPlan}
        planState={planState}
        onPlan={() => navigation.navigate('PlanDayOutfit', { date: selected })}
        onChangePlan={() =>
          navigation.navigate('PlanDayOutfit', { date: selected })
        }
        onRemovePlan={() => {
          if (dayPlan !== undefined) handleRemove(dayPlan.scheduleId);
        }}
        isRemoving={
          remove.isPending && remove.variables === dayPlan?.scheduleId
        }
      />
    ) : null;

  const renderBody = () => {
    if (events.isPending) {
      return (
        <View
          accessible
          accessibilityLabel="Loading your calendar"
          accessibilityLiveRegion="polite"
          style={styles.skeletons}
        >
          <Skeleton height={SKELETON_CARD_HEIGHT} radius="lg" />
          <Skeleton height={SKELETON_CARD_HEIGHT} radius="lg" />
        </View>
      );
    }

    // Only when there is nothing to show: a failed refresh keeps the events already loaded.
    if (!events.data) {
      return (
        <EmptyState
          title="Couldn’t load your calendar"
          message={describeCalendarError(events.error)}
          actionLabel="Try again"
          onAction={() => void handleRefresh()}
        />
      );
    }

    if (events.data.length === 0) {
      return (
        // Scrolls, so the strip, the day's outfit and Google still fit a small phone or large text.
        <ScrollView
          contentContainerStyle={styles.emptyContent}
          refreshControl={refreshControl}
        >
          <EmptyState
            title="Nothing coming up"
            message="Events you add, or import from Google Calendar, will show here so outfit ideas can fit your days."
            actionLabel="Add event"
            onAction={() => navigation.navigate('EventForm', { day: selected })}
          />
          <View style={styles.footer}>
            {planNotice}
            {removeError}
            {dayOutfit}
            <GoogleCalendarCard />
          </View>
        </ScrollView>
      );
    }

    return (
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={refreshControl}
      >
        <Text style={styles.dayHeading} accessibilityRole="header">
          {dayHeading(selectedDate, today)}
        </Text>
        {planNotice}
        {removeError}
        {dayEvents.length === 0 ? (
          <Text style={styles.empty}>No events on this day.</Text>
        ) : (
          dayEvents.map(event => (
            <EventCard
              key={event.id}
              event={event}
              day={selected}
              plan={plans.get(event.id)}
              planState={planState}
              onPlan={() =>
                navigation.navigate('PlanOutfit', {
                  calendarEventId: event.id,
                  date: selected,
                })
              }
              onChangePlan={() => {
                const plan = plans.get(event.id);
                if (plan === undefined) return;
                navigation.navigate('PlanOutfit', {
                  calendarEventId: event.id,
                  date: selected,
                });
              }}
              onRemovePlan={() => {
                const plan = plans.get(event.id);
                if (plan !== undefined) handleRemove(plan.scheduleId);
              }}
              isRemoving={
                remove.isPending &&
                remove.variables === plans.get(event.id)?.scheduleId
              }
              onEdit={
                event.isFromGoogle
                  ? undefined
                  : () =>
                      navigation.navigate('EventForm', { eventId: event.id })
              }
            />
          ))
        )}
        {dayOutfit}
        <GoogleCalendarCard />
      </ScrollView>
    );
  };

  // With no events at all the strip still shows, so an outfit can be planned for any day.
  const showStrip = events.data !== undefined;

  return (
    <Screen edges={['top']}>
      <ScreenHeader
        title="Calendar"
        subtitle={monthAndYear(selectedDate)}
        action={
          <Pressable
            onPress={() => navigation.navigate('EventForm', { day: selected })}
            accessibilityRole="button"
            accessibilityLabel="Add event"
            style={styles.add}
          >
            <Plus
              color={colours.text}
              size={ADD_ICON_SIZE}
              strokeWidth={ADD_ICON_STROKE}
            />
          </Pressable>
        }
      />
      {showStrip ? (
        <View style={styles.strip}>
          <DayStrip
            days={days}
            selected={selected}
            eventCounts={eventCounts}
            onSelect={setChosen}
          />
        </View>
      ) : null}
      <View style={styles.body}>{renderBody()}</View>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    body: {
      flex: 1,
    },
    add: {
      minWidth: MIN_TOUCH_TARGET,
      minHeight: MIN_TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
    strip: {
      paddingVertical: spacing.sm,
    },
    footer: {
      gap: spacing.md,
      padding: spacing.lg,
    },
    skeletons: {
      padding: spacing.lg,
      gap: spacing.md,
    },
    content: {
      padding: spacing.lg,
      gap: spacing.md,
    },
    // Lets the empty state fill the screen when there is room, and scroll when there is not.
    emptyContent: {
      flexGrow: 1,
    },
    dayHeading: {
      ...typography.h2,
      color: colours.text,
    },
    empty: {
      ...typography.body,
      color: colours.textSecondary,
    },
    notice: {
      gap: spacing.sm,
    },
    noticeText: {
      ...typography.body,
      color: colours.textSecondary,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
