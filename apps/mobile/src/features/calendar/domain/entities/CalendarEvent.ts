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

/** The days to ask for, `YYYY-MM-DD`, read in `timezone` (an IANA name). */
export interface EventRange {
  readonly from: string;
  readonly to: string;
  readonly timezone: string;
}
