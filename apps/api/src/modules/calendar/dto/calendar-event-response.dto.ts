import type { CalendarEvent as CalendarEventRow } from '@serendeva/database';
import {
  CALENDAR_EVENT_SOURCE,
  type CalendarEvent,
  type CalendarEventOutfit,
} from '@serendeva/types';

/** Output shaping for `CalendarEvent` rows -- drops `userId` and reduces `googleEventId` to a `source` flag. */
export class CalendarEventResponseDto {
  static from(event: CalendarEventRow): CalendarEvent {
    return {
      id: event.id,
      title: event.title,
      description: event.description,
      startAt: event.startAt.toISOString(),
      endAt: event.endAt?.toISOString() ?? null,
      isAllDay: event.isAllDay,
      location: event.location,
      latitude: event.latitude,
      longitude: event.longitude,
      isIndoor: event.isIndoor,
      occasion: event.occasion,
      dressCode: event.dressCode,
      timezone: event.timezone,
      source: event.googleEventId ? CALENDAR_EVENT_SOURCE.GOOGLE : CALENDAR_EVENT_SOURCE.APP,
      createdAt: event.createdAt.toISOString(),
      updatedAt: event.updatedAt.toISOString(),
    };
  }
}

/** What to select of an `OutfitSchedule` row so it can be shaped by {@link CalendarEventOutfitResponseDto}. */
export const EVENT_OUTFIT_SELECT = {
  id: true,
  date: true,
  notes: true,
  outfit: {
    select: { id: true, name: true, occasion: true, matchScore: true, previewKey: true },
  },
} as const;

/** An `OutfitSchedule` row joined to the outfit it plans, as selected with {@link EVENT_OUTFIT_SELECT}. */
export interface EventOutfitRow {
  readonly id: string;
  readonly date: Date;
  readonly notes: string | null;
  readonly outfit: {
    readonly id: string;
    readonly name: string | null;
    readonly occasion: CalendarEvent['occasion'];
    readonly matchScore: number | null;
    readonly previewKey: string | null;
  };
}

/** Mints a signed preview URL at read time (DATABASE_SCHEMA.md §3.6) -- the R2 key never leaves the API. */
export class CalendarEventOutfitResponseDto {
  static async from(
    row: EventOutfitRow,
    getSignedUrl: (key: string) => Promise<string>,
  ): Promise<CalendarEventOutfit> {
    return {
      scheduleId: row.id,
      date: row.date.toISOString().slice(0, 10),
      notes: row.notes,
      outfit: {
        id: row.outfit.id,
        name: row.outfit.name,
        occasion: row.outfit.occasion,
        matchScore: row.outfit.matchScore,
        previewUrl: row.outfit.previewKey ? await getSignedUrl(row.outfit.previewKey) : null,
      },
    };
  }
}
