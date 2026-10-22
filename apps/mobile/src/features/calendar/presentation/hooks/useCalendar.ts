import { queryKeys } from '@serendeva/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { CalendarRemoteDataSource } from '../../data/datasources/CalendarRemoteDataSource';
import { CalendarRepositoryImpl } from '../../data/repositories/CalendarRepositoryImpl';
import type {
  CalendarEvent,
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

/** The outfits planned for one event. */
export function usePlannedOutfits(
  eventId: string,
): UseQueryResult<readonly PlannedOutfit[]> {
  return useQuery({
    queryKey: queryKeys.calendar.plannedOutfits(eventId),
    queryFn: ({ signal }) => repository.listPlannedOutfits(eventId, signal),
  });
}
