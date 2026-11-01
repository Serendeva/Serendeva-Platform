import type {
  CalendarEvent,
  EventDraft,
  EventRange,
  GoogleConnection,
  GoogleSyncOutcome,
  PlanRequest,
  PlannedOutfit,
  ScheduleRange,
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
  /** Every outfit planned within the range, for events and days alike. */
  listSchedule(
    range: ScheduleRange,
    signal?: AbortSignal,
  ): Promise<readonly PlannedOutfit[]>;
  /** Plans the outfit; asking again for the same outfit and date changes nothing. */
  planOutfit(request: PlanRequest): Promise<PlannedOutfit>;
  /** Takes the outfit off the plan; the outfit itself stays. */
  removePlan(scheduleId: string): Promise<void>;
}
