import type {
  CalendarEvent,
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
  getGoogleConnection(signal?: AbortSignal): Promise<GoogleConnection>;
  syncGoogle(): Promise<GoogleSyncOutcome>;
  disconnectGoogle(): Promise<void>;
  listPlannedOutfits(
    eventId: string,
    signal?: AbortSignal,
  ): Promise<readonly PlannedOutfit[]>;
}
