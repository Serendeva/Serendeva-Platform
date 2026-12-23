import type {
  CalendarEvent as EventResponse,
  ScheduleEntry,
} from '@serendeva/types';
import type {
  CalendarEvent,
  EventDraft,
  EventRange,
  GoogleConnection,
  GoogleSyncOutcome,
  PlanRequest,
  PlannedOutfit,
  ScheduleRange,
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
    hasPlace: response.latitude !== null && response.longitude !== null,
    occasion: response.occasion,
    dressCode: response.dressCode,
    isFromGoogle: response.source === 'GOOGLE',
    timeZone: response.timezone,
  };
}

function toPlanned(entry: ScheduleEntry): PlannedOutfit {
  return {
    scheduleId: entry.scheduleId,
    calendarEventId: entry.calendarEventId,
    outfitId: entry.outfit.id,
    date: entry.date,
    notes: entry.notes,
    name: entry.outfit.name,
    occasion: entry.outfit.occasion,
    previewUrl: entry.outfit.previewUrl,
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

  async getEvent(
    eventId: string,
    signal?: AbortSignal,
  ): Promise<CalendarEvent> {
    return toEvent(await this.remote.get(eventId, signal));
  }

  async createEvent(draft: EventDraft): Promise<CalendarEvent> {
    return toEvent(await this.remote.create(draft));
  }

  async updateEvent(
    eventId: string,
    draft: EventDraft,
  ): Promise<CalendarEvent> {
    return toEvent(await this.remote.update(eventId, draft));
  }

  deleteEvent(eventId: string): Promise<void> {
    return this.remote.remove(eventId);
  }

  async getGoogleConnection(signal?: AbortSignal): Promise<GoogleConnection> {
    const status = await this.remote.googleStatus(signal);
    return {
      isConnected: status.connected,
      lastSyncedAt:
        status.lastSyncedAt === null ? null : new Date(status.lastSyncedAt),
    };
  }

  async syncGoogle(): Promise<GoogleSyncOutcome> {
    const result = await this.remote.googleSync();
    return result.status === 'AUTHORIZATION_REQUIRED'
      ? { kind: 'authorize', authorizationUrl: result.authorizationUrl }
      : {
          kind: 'synced',
          imported: result.imported,
          updated: result.updated,
          removed: result.removed,
        };
  }

  disconnectGoogle(): Promise<void> {
    return this.remote.googleDisconnect();
  }

  async listSchedule(
    range: ScheduleRange,
    signal?: AbortSignal,
  ): Promise<readonly PlannedOutfit[]> {
    return (await this.remote.schedule(range, signal)).map(toPlanned);
  }

  async planOutfit(request: PlanRequest): Promise<PlannedOutfit> {
    return toPlanned(await this.remote.createPlan(request));
  }

  removePlan(scheduleId: string): Promise<void> {
    return this.remote.deletePlan(scheduleId);
  }
}
