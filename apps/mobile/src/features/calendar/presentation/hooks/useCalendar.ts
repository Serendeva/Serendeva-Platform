import { queryKeys } from '@serendeva/api-client';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { isApiError } from '../../../../core/api/errors';
import { CalendarRemoteDataSource } from '../../data/datasources/CalendarRemoteDataSource';
import { CalendarRepositoryImpl } from '../../data/repositories/CalendarRepositoryImpl';
import type {
  CalendarEvent,
  EventDraft,
  GoogleConnection,
  GoogleSyncOutcome,
  PlanRequest,
  PlannedOutfit,
} from '../../domain/entities/CalendarEvent';
import { DAYS_SHOWN, addDays, dayKey, deviceTimeZone } from '../utils/dates';
import { ChangePlanError } from '../utils/errors';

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

/**
 * The days the schedule is read for: the days shown, plus two before and one after. An entry is dated
 * in its event's own zone, and zones are up to 25 hours apart, so its date can be two days off the
 * date on this phone (39 days in all, inside the API's 92).
 */
function scheduleRange(today: Date): {
  readonly from: string;
  readonly to: string;
} {
  return {
    from: dayKey(addDays(today, -2)),
    to: dayKey(addDays(today, DAYS_SHOWN + 1)),
  };
}

/** Every outfit planned for the days the calendar shows, in one request instead of one per event. */
export function useSchedule(
  today: Date,
): UseQueryResult<readonly PlannedOutfit[]> {
  const range = scheduleRange(today);
  return useQuery({
    queryKey: queryKeys.calendar.schedule(range),
    queryFn: ({ signal }) => repository.listSchedule(range, signal),
  });
}

/** Every cached window of the schedule (`['calendar', 'schedule', range]`), whatever its range. */
const scheduleKey = [...queryKeys.calendar.all(), 'schedule'] as const;

/** Edits the plan in every cached window at once, so the card changes before the refetch lands. */
function patchSchedule(
  queryClient: QueryClient,
  edit: (rows: readonly PlannedOutfit[]) => readonly PlannedOutfit[],
): void {
  queryClient.setQueriesData<readonly PlannedOutfit[]>(
    { queryKey: scheduleKey },
    rows => (rows === undefined ? rows : edit(rows)),
  );
}

/** The plan with `planned` in place of whatever the same event, or the same day's own outfit, had. */
function withPlan(
  rows: readonly PlannedOutfit[],
  planned: PlannedOutfit,
): readonly PlannedOutfit[] {
  return [
    ...rows.filter(
      row =>
        row.scheduleId !== planned.scheduleId &&
        (planned.calendarEventId === null
          ? row.calendarEventId !== null || row.date !== planned.date
          : row.calendarEventId !== planned.calendarEventId),
    ),
    planned,
  ];
}

/**
 * What else is stale after a refused plan: another device may have planned something first, the
 * event may have moved or gone, the outfit may have been deleted.
 */
function refreshAfterRefusal(queryClient: QueryClient, error: unknown): void {
  if (isApiError(error, 'OUTFIT_NOT_FOUND')) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.outfits.all() });
  }
  void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() });
}

/** Plans an outfit for an event or a day. The card shows it at once; the calendar is read again afterwards. */
export function usePlanOutfit(): UseMutationResult<
  PlannedOutfit,
  Error,
  PlanRequest
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request => repository.planOutfit(request),
    onSuccess: planned => {
      patchSchedule(queryClient, rows => withPlan(rows, planned));
      return queryClient.invalidateQueries({
        queryKey: queryKeys.calendar.all(),
      });
    },
    onError: error => refreshAfterRefusal(queryClient, error),
  });
}

/**
 * Swaps the outfit planned for an event: the API has no change, so the old entry is taken off and
 * the new one planned, in that order. If planning fails after the old one went, it is put back once,
 * and the error says which way it ended.
 */
export function useChangePlan(): UseMutationResult<
  PlannedOutfit,
  Error,
  { readonly current: PlannedOutfit; readonly request: PlanRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ current, request }) => {
      await removeIfThere(current.scheduleId);
      try {
        return await repository.planOutfit(request);
      } catch (error) {
        throw new ChangePlanError(error, await restore(current));
      }
    },
    onSuccess: (planned, { current }) => {
      patchSchedule(queryClient, rows =>
        withPlan(
          rows.filter(row => row.scheduleId !== current.scheduleId),
          planned,
        ),
      );
    },
    onError: error =>
      refreshAfterRefusal(
        queryClient,
        error instanceof ChangePlanError ? error.cause : error,
      ),
    // Whatever happened, the card should show what the server holds.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() }),
  });
}

/** Takes an outfit off an event. An entry that is already gone counts as taken off. */
export function useRemovePlan(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeIfThere,
    onSuccess: (_result, scheduleId) => {
      patchSchedule(queryClient, rows =>
        rows.filter(row => row.scheduleId !== scheduleId),
      );
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() }),
  });
}

async function removeIfThere(scheduleId: string): Promise<void> {
  try {
    await repository.removePlan(scheduleId);
  } catch (error) {
    if (!isApiError(error, 'SCHEDULE_NOT_FOUND')) throw error;
  }
}

/** One try at putting a plan back as it was (an event's or a day's); false when that failed too. */
async function restore(previous: PlannedOutfit): Promise<boolean> {
  try {
    await repository.planOutfit({
      outfitId: previous.outfitId,
      ...(previous.calendarEventId === null
        ? {}
        : { calendarEventId: previous.calendarEventId }),
      date: previous.date,
      ...(previous.notes === null ? {} : { notes: previous.notes }),
    });
    return true;
  } catch {
    return false;
  }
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
