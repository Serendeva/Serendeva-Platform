import { useMemo, type ReactElement } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  EmptyState,
  Screen,
  ScreenHeader,
  Skeleton,
} from '../../../../design-system';
import { EventForm } from '../components/EventForm';
import { useCalendarEvent } from '../hooks/useCalendar';
import { draftFromEvent, newDraft } from '../utils/draft';
import { parseDayKey } from '../utils/dates';
import { describeCalendarError } from '../utils/errors';

type Props = NativeStackScreenProps<RootStackParamList, 'EventForm'>;

const SKELETON_HEIGHT = 56;

/** Adds an event (on the day being looked at) or, given an `eventId`, changes one. */
export function EventFormScreen({ navigation, route }: Props): ReactElement {
  const { eventId, day } = route.params;
  if (eventId === undefined) {
    return (
      <AddEvent
        day={day}
        onDone={navigation.goBack}
        onBack={navigation.goBack}
      />
    );
  }
  return (
    <EditEvent
      eventId={eventId}
      onDone={navigation.goBack}
      onBack={navigation.goBack}
    />
  );
}

function AddEvent({
  day,
  onDone,
  onBack,
}: {
  readonly day: string | undefined;
  readonly onDone: () => void;
  readonly onBack: () => void;
}): ReactElement {
  const initial = useMemo(
    () => newDraft(day === undefined ? new Date() : parseDayKey(day)),
    [day],
  );
  return (
    <Screen edges={['top']}>
      <EventForm initial={initial} onDone={onDone} onBack={onBack} />
    </Screen>
  );
}

function EditEvent({
  eventId,
  onDone,
  onBack,
}: {
  readonly eventId: string;
  readonly onDone: () => void;
  readonly onBack: () => void;
}): ReactElement {
  const event = useCalendarEvent(eventId);

  if (event.isPending) {
    return (
      <Screen edges={['top']}>
        <ScreenHeader title="Edit event" onBack={onBack} />
        <Skeleton height={SKELETON_HEIGHT} radius="lg" />
      </Screen>
    );
  }
  if (event.data === undefined) {
    return (
      <Screen edges={['top']}>
        <ScreenHeader title="Edit event" onBack={onBack} />
        <EmptyState
          title="Couldn’t open this event"
          message={describeCalendarError(event.error)}
          actionLabel="Try again"
          onAction={() => void event.refetch()}
        />
      </Screen>
    );
  }
  if (event.data.isFromGoogle) {
    return (
      <Screen edges={['top']}>
        <ScreenHeader title="Edit event" onBack={onBack} />
        <EmptyState
          title="This event comes from Google"
          message="Change it in Google Calendar and it will update here."
        />
      </Screen>
    );
  }
  return (
    <Screen edges={['top']}>
      <EventForm
        initial={draftFromEvent(event.data)}
        eventId={eventId}
        onDone={onDone}
        onBack={onBack}
      />
    </Screen>
  );
}
