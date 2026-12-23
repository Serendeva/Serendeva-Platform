export interface CalendarEvent {
  readonly id: string;
  readonly title: string;
  readonly startsAt: Date;
  /** Null for an event with no end. */
  readonly endsAt: Date | null;
  readonly isAllDay: boolean;
  readonly location: string | null;
  /** Has a latitude and longitude, so suggestions for it can use the forecast there. */
  readonly hasPlace: boolean;
  /** The API's occasion code, e.g. `WEDDING`; null when the event has none. */
  readonly occasion: string | null;
  readonly dressCode: string | null;
  /** Imported from Google Calendar, which owns it. */
  readonly isFromGoogle: boolean;
  /** The IANA zone the event is lived in; null means UTC, as the API reads it. */
  readonly timeZone: string | null;
}

/**
 * An outfit planned for an event, on one of its days. An event holds one outfit, on one date.
 * `previewUrl` is a signed URL that expires, so it is never stored.
 */
export interface PlannedOutfit {
  readonly scheduleId: string;
  /** The event it is planned for; null for the day's own outfit. */
  readonly calendarEventId: string | null;
  readonly outfitId: string;
  /** The day it is planned for, `YYYY-MM-DD`, read in the event's zone. */
  readonly date: string;
  readonly notes: string | null;
  readonly name: string | null;
  /** The API's occasion code; null when the outfit has none. */
  readonly occasion: string | null;
  readonly previewUrl: string | null;
}

/** Planning an outfit for an event: `date` is one of the event's days in its own zone. */
export interface PlanRequest {
  readonly outfitId: string;
  /** The event it is for; left out for the day's own outfit (one per day). */
  readonly calendarEventId?: string;
  readonly date: string;
  readonly notes?: string;
}

/** The days to read the plan for, `YYYY-MM-DD`, both ends included. */
export interface ScheduleRange {
  readonly from: string;
  readonly to: string;
}

/** Whether the person's Google Calendar is linked. Never carries tokens. */
export interface GoogleConnection {
  readonly isConnected: boolean;
  /** Null when never synced. */
  readonly lastSyncedAt: Date | null;
}

/** Asking to sync either needs the person to allow it in the browser first, or has synced. */
export type GoogleSyncOutcome =
  | { readonly kind: 'authorize'; readonly authorizationUrl: string }
  | {
      readonly kind: 'synced';
      readonly imported: number;
      readonly updated: number;
      readonly removed: number;
    };

/** The days to ask for, `YYYY-MM-DD`, read in `timezone` (an IANA name). */
export interface EventRange {
  readonly from: string;
  readonly to: string;
  readonly timezone: string;
}

/** What the person fills in to add or change an event of their own. */
export interface EventDraft {
  readonly title: string;
  readonly startsAt: Date;
  /** Null when the event has no end. */
  readonly endsAt: Date | null;
  readonly isAllDay: boolean;
  readonly location: string | null;
  /** The API's occasion code, e.g. `WEDDING`; null when none is chosen. */
  readonly occasion: string | null;
  readonly dressCode: string | null;
}
