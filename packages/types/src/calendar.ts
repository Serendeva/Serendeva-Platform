import { z } from 'zod';

import { paginationQuerySchema } from './api';
import { OCCASION } from './enums';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD');

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** IANA timezone name, e.g. "Asia/Colombo" (DATABASE_SCHEMA.md — required for correct outfit-day mapping). */
const timeZoneSchema = z.string().max(100).refine(isValidTimeZone, 'must be an IANA timezone');

const calendarEventFieldsSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(1000).nullish(),

  startAt: z.string().datetime({ offset: true }),
  endAt: z.string().datetime({ offset: true }).nullish(),
  isAllDay: z.boolean().optional(),

  location: z.string().max(255).nullish(),
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  isIndoor: z.boolean().nullish(),

  occasion: z.nativeEnum(OCCASION).nullish(),
  dressCode: z.string().max(120).nullish(),

  timezone: timeZoneSchema.nullish(),
});

type CalendarEventFields = Partial<z.infer<typeof calendarEventFieldsSchema>>;

/**
 * Cross-field rules that hold whenever both fields are present in the same payload.
 * A PATCH carrying only one side is re-checked against the stored row in the API service.
 */
function refineCalendarEvent(value: CalendarEventFields, ctx: z.RefinementCtx): void {
  if (value.startAt && value.endAt && Date.parse(value.endAt) < Date.parse(value.startAt)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endAt'],
      message: 'endAt must not be before startAt',
    });
  }
  if ('latitude' in value || 'longitude' in value) {
    if ((value.latitude == null) !== (value.longitude == null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['longitude'],
        message: 'latitude and longitude must be provided together',
      });
    }
  }
}

export const createCalendarEventSchema = calendarEventFieldsSchema.superRefine(refineCalendarEvent);

export type CreateCalendarEventInput = z.infer<typeof createCalendarEventSchema>;

export const updateCalendarEventSchema = calendarEventFieldsSchema
  .partial()
  .superRefine(refineCalendarEvent);

export type UpdateCalendarEventInput = z.infer<typeof updateCalendarEventSchema>;

export const calendarEventFilterSchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  /** Timezone the `from`/`to` dates are interpreted in (API_DESIGN.md §1.1); defaults to UTC. */
  timezone: timeZoneSchema.optional(),
});

export type CalendarEventFilter = z.infer<typeof calendarEventFilterSchema>;

export const listCalendarEventsQuerySchema = calendarEventFilterSchema
  .merge(paginationQuerySchema)
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ['to'],
    message: 'to must not be before from',
  });

export type ListCalendarEventsQuery = z.infer<typeof listCalendarEventsQuerySchema>;

/** Where an event came from. Google-synced events are owned by Google and read-only here. */
export const CALENDAR_EVENT_SOURCE = {
  APP: 'APP',
  GOOGLE: 'GOOGLE',
} as const;
export type CalendarEventSource =
  (typeof CALENDAR_EVENT_SOURCE)[keyof typeof CALENDAR_EVENT_SOURCE];

export interface CalendarEvent {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;

  readonly startAt: string;
  readonly endAt: string | null;
  readonly isAllDay: boolean;

  readonly location: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly isIndoor: boolean | null;

  readonly occasion: keyof typeof OCCASION | null;
  readonly dressCode: string | null;

  readonly timezone: string | null;
  readonly source: CalendarEventSource;

  readonly createdAt: string;
  readonly updatedAt: string;
}

/** `GET /calendar/sync/google` — never carries tokens. */
export interface CalendarConnectionStatus {
  readonly connected: boolean;
  readonly provider: string | null;
  readonly lastSyncedAt: string | null;
}

export const GOOGLE_CALENDAR_SYNC_STATUS = {
  AUTHORIZATION_REQUIRED: 'AUTHORIZATION_REQUIRED',
  SYNCED: 'SYNCED',
} as const;

/** `POST /calendar/sync/google` — either the consent URL to open, or the result of a sync run. */
export type GoogleCalendarSyncResult =
  | {
      readonly status: typeof GOOGLE_CALENDAR_SYNC_STATUS.AUTHORIZATION_REQUIRED;
      readonly authorizationUrl: string;
    }
  | {
      readonly status: typeof GOOGLE_CALENDAR_SYNC_STATUS.SYNCED;
      readonly imported: number;
      readonly updated: number;
      readonly removed: number;
      readonly lastSyncedAt: string;
    };

/** One row of `GET /calendar/events/:id/outfits` — an outfit planned for the event. */
export interface CalendarEventOutfit {
  readonly scheduleId: string;
  readonly date: string;
  readonly notes: string | null;
  readonly outfit: {
    readonly id: string;
    readonly name: string | null;
    readonly occasion: keyof typeof OCCASION | null;
    readonly matchScore: number | null;
    readonly previewUrl: string | null;
  };
}
