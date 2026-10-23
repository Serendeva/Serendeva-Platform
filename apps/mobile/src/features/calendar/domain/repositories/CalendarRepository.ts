import type {
  CalendarEvent,
  EventDraft,
  EventRange,
  GoogleConnection,
  GoogleSyncOutcome,
  PlannedOutfit,
} from '../entities/CalendarEvent';

export interface CalendarRepository {
  listEvents(
    range: EventRange,
    signal?: AbortSignal,
  ): Promise<readonly CalendarEvent[]>;
  getEvent(eventId: string, signal?: AbortSignal): Promise<CalendarEvent>;
  createEvent(draft: EventDraft): Promise<CalendarEvent>;
  updateEvent(eventId: string, draft: EventDraft): Promise<CalendarEvent>;
  deleteEvent(eventId: string): Promise<void>;
  getGoogleConnection(signal?: AbortSignal): Promise<GoogleConnection>;
  syncGoogle(): Promise<GoogleSyncOutcome>;
  disconnectGoogle(): Promise<void>;
  listPlannedOutfits(
    eventId: string,
    signal?: AbortSignal,
  ): Promise<readonly PlannedOutfit[]>;
}
