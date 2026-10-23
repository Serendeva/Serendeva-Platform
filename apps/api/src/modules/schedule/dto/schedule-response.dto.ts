import type { ScheduleEntry } from '@serendeva/types';
import {
  CalendarEventOutfitResponseDto,
  EVENT_OUTFIT_SELECT,
  type EventOutfitRow,
} from '../../calendar/dto/calendar-event-response.dto';

/** What to select of an `OutfitSchedule` row: the event-outfit row (shared with the calendar) plus its event. */
export const SCHEDULE_ENTRY_SELECT = { ...EVENT_OUTFIT_SELECT, calendarEventId: true } as const;

export interface ScheduleEntryRow extends EventOutfitRow {
  readonly calendarEventId: string | null;
}

/** The calendar's event-outfit shaping (signed preview URL minted here) plus `calendarEventId`. */
export class ScheduleEntryResponseDto {
  static async from(
    row: ScheduleEntryRow,
    getSignedUrl: (key: string) => Promise<string>,
  ): Promise<ScheduleEntry> {
    return {
      ...(await CalendarEventOutfitResponseDto.from(row, getSignedUrl)),
      calendarEventId: row.calendarEventId,
    };
  }
}
