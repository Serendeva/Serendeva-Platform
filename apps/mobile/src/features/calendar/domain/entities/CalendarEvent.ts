export interface CalendarEvent {
  readonly id: string;
  readonly title: string;
  readonly startsAt: Date;
  /** Null for an event with no end. */
  readonly endsAt: Date | null;
  readonly isAllDay: boolean;
  readonly location: string | null;
  /** The API's occasion code, e.g. `WEDDING`; null when the event has none. */
  readonly occasion: string | null;
  readonly dressCode: string | null;
  /** Imported from Google Calendar, which owns it. */
  readonly isFromGoogle: boolean;
}

/** An outfit planned for one day of an event. `previewUrl` is a signed URL that expires, so it is never stored. */
export interface PlannedOutfit {
  readonly scheduleId: string;
  /** The day it is planned for, `YYYY-MM-DD`. */
  readonly date: string;
  readonly name: string | null;
  readonly previewUrl: string | null;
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
