import { z } from 'zod';

import { paginationQuerySchema } from './api';
import type { CalendarEventOutfit } from './calendar';

/** Most days one `GET /schedule` may span, counting both ends (a calendar quarter at its longest). */
export const MAX_SCHEDULE_RANGE_DAYS = 92;

/** Most entries a user may keep dated today or later (`409 SCHEDULE_LIMIT_EXCEEDED`). */
export const MAX_FUTURE_SCHEDULE_ENTRIES = 400;

const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC midnight of a `YYYY-MM-DD` string, or null when it is not a real calendar date. */
function parseCalendarDate(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  // Date.UTC rolls an impossible date over (Feb 30 -> Mar 2) and maps years 0-99 to 19xx, so a date
  // is real only when it reads back as the same year, month and day.
  const isReal =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isReal ? time : null;
}

/** A real calendar day as `YYYY-MM-DD` (no time, no zone): `2026-02-30` is refused, not rolled over. */
export const scheduleDateSchema = z
  .string()
  .refine((value) => parseCalendarDate(value) !== null, 'must be a real date in YYYY-MM-DD form');

/**
 * `POST /schedule` body. With `calendarEventId` the entry belongs to that event (one outfit per event,
 * and `date` must fall on one of the event's days); without it, it is the day's general outfit (one per day).
 */
export const createScheduleEntrySchema = z
  .object({
    outfitId: z.string().min(1).max(128),
    date: scheduleDateSchema,
    calendarEventId: z.string().min(1).max(128).nullish(),
    notes: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type CreateScheduleEntryInput = z.infer<typeof createScheduleEntrySchema>;

/** `GET /schedule`: both ends are required, inclusive, and at most {@link MAX_SCHEDULE_RANGE_DAYS} days apart. */
export const listScheduleQuerySchema = z
  .object({ from: scheduleDateSchema, to: scheduleDateSchema })
  .merge(paginationQuerySchema)
  .superRefine((query, ctx) => {
    const from = parseCalendarDate(query.from);
    const to = parseCalendarDate(query.to);
    if (from === null || to === null) return; // already reported on the field itself
    if (to < from) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'to must not be before from',
      });
    } else if ((to - from) / DAY_MS + 1 > MAX_SCHEDULE_RANGE_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: `the range may span at most ${MAX_SCHEDULE_RANGE_DAYS} days`,
      });
    }
  });
export type ListScheduleQuery = z.infer<typeof listScheduleQuerySchema>;

/**
 * One planned outfit: the row shape of `GET /calendar/events/:id/outfits`, plus the event it belongs to
 * (`null` for the day's general outfit). `date` is the calendar day (`YYYY-MM-DD`).
 */
export interface ScheduleEntry extends CalendarEventOutfit {
  readonly calendarEventId: string | null;
}
