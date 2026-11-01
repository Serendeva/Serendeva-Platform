import { queryKeys } from '@serendeva/api-client';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { CalendarRemoteDataSource } from '../../data/datasources/CalendarRemoteDataSource';
import { CalendarRepositoryImpl } from '../../data/repositories/CalendarRepositoryImpl';
import type {
  CalendarEvent,
  EventDraft,
  GoogleConnection,
  GoogleSyncOutcome,
  PlannedOutfit,
} from '../../domain/entities/CalendarEvent';
import { DAYS_SHOWN, addDays, dayKey, deviceTimeZone } from '../utils/dates';

const repository = new CalendarRepositoryImpl(new CalendarRemoteDataSource());

/** The events from `today` through the days the calendar shows. */
export function useUpcomingEvents(
  today: Date,
): UseQueryResult<readonly CalendarEvent[]> {
  const range = {
    from: dayKey(today),
    to: dayKey(addDays(today, DAYS_SHOWN - 1)),
  };
  return useQuery({
    queryKey: queryKeys.calendar.events(range),
    queryFn: ({ signal }) =>
      repository.listEvents({ ...range, timezone: deviceTimeZone() }, signal),
  });
}

/** One event, for the form that changes it. */
export function useCalendarEvent(
  eventId: string,
): UseQueryResult<CalendarEvent> {
  return useQuery({
    queryKey: queryKeys.calendar.event(eventId),
    queryFn: ({ signal }) => repository.getEvent(eventId, signal),
  });
}

/** Adds an event, or changes one when `eventId` is given. The calendar is read again afterwards. */
export function useSaveEvent(): UseMutationResult<
  CalendarEvent,
  Error,
  { readonly eventId?: string; readonly draft: EventDraft }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, draft }) =>
      eventId === undefined
        ? repository.createEvent(draft)
        : repository.updateEvent(eventId, draft),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() }),
  });
}

/** Deletes an event of the person's own. */
export function useDeleteEvent(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (eventId: string) => repository.deleteEvent(eventId),
    onSuccess: (_result, eventId) => {
      // Reading it again would only 404.
      queryClient.removeQueries({
        queryKey: queryKeys.calendar.event(eventId),
      });
      return queryClient.invalidateQueries({
        queryKey: queryKeys.calendar.all(),
      });
    },
  });
}

/** The outfits planned for one event. */
export function usePlannedOutfits(
  eventId: string,
): UseQueryResult<readonly PlannedOutfit[]> {
  return useQuery({
    queryKey: queryKeys.calendar.plannedOutfits(eventId),
    queryFn: ({ signal }) => repository.listPlannedOutfits(eventId, signal),
  });
}

/** Whether Google Calendar is linked, and when it last synced. */
export function useGoogleConnection(): UseQueryResult<GoogleConnection> {
  return useQuery({
    queryKey: queryKeys.calendar.google(),
    queryFn: ({ signal }) => repository.getGoogleConnection(signal),
  });
}

/**
 * Syncs Google Calendar. When the person has not allowed it yet, the answer is the Google page to
 * open for that; otherwise the events are fresh, so the list and the connection are asked for again.
 */
export function useSyncGoogle(): UseMutationResult<
  GoogleSyncOutcome,
  Error,
  void
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => repository.syncGoogle(),
    onSuccess: outcome => {
      if (outcome.kind === 'synced') {
        return queryClient.invalidateQueries({
          queryKey: queryKeys.calendar.all(),
        });
      }
    },
  });
}

/** Unlinks Google Calendar; the events it brought in go too. */
export function useDisconnectGoogle(): UseMutationResult<void, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => repository.disconnectGoogle(),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() }),
  });
}
