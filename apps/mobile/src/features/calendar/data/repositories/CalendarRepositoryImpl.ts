import type { CalendarEvent as EventResponse } from '@serendeva/types';
import type {
  CalendarEvent,
  EventRange,
  PlannedOutfit,
} from '../../domain/entities/CalendarEvent';
import type { CalendarRepository } from '../../domain/repositories/CalendarRepository';
import type { CalendarRemoteDataSource } from '../datasources/CalendarRemoteDataSource';

function toEvent(response: EventResponse): CalendarEvent {
  return {
    id: response.id,
    title: response.title,
    startsAt: new Date(response.startAt),
    endsAt: response.endAt === null ? null : new Date(response.endAt),
    isAllDay: response.isAllDay,
    location: response.location,
    occasion: response.occasion,
    dressCode: response.dressCode,
    isFromGoogle: response.source === 'GOOGLE',
  };
}

export class CalendarRepositoryImpl implements CalendarRepository {
  constructor(private readonly remote: CalendarRemoteDataSource) {}

  async listEvents(
    range: EventRange,
    signal?: AbortSignal,
  ): Promise<readonly CalendarEvent[]> {
    return (await this.remote.events(range, signal)).map(toEvent);
  }

  async listPlannedOutfits(
    eventId: string,
    signal?: AbortSignal,
  ): Promise<readonly PlannedOutfit[]> {
    const rows = await this.remote.plannedOutfits(eventId, signal);
    return rows.map(row => ({
      scheduleId: row.scheduleId,
      date: row.date,
      name: row.outfit.name,
      previewUrl: row.outfit.previewUrl,
    }));
  }
}
