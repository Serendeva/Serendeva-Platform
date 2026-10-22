import type {
  CalendarEvent,
  EventRange,
  PlannedOutfit,
} from '../entities/CalendarEvent';

export interface CalendarRepository {
  listEvents(
    range: EventRange,
    signal?: AbortSignal,
  ): Promise<readonly CalendarEvent[]>;
  listPlannedOutfits(
    eventId: string,
    signal?: AbortSignal,
  ): Promise<readonly PlannedOutfit[]>;
}
