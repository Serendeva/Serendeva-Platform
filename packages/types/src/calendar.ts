import { z } from 'zod';

import { OCCASION } from './enums';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD');

export const createCalendarEventSchema = z.object({
  title: z.string().min(1).max(120),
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

  timezone: z.string().max(100).nullish(),
});

export type CreateCalendarEventInput = z.infer<typeof createCalendarEventSchema>;

export const updateCalendarEventSchema = createCalendarEventSchema.partial();

export type UpdateCalendarEventInput = z.infer<typeof updateCalendarEventSchema>;

export const calendarEventFilterSchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
});

export type CalendarEventFilter = z.infer<typeof calendarEventFilterSchema>;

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

  readonly createdAt: string;
  readonly updatedAt: string;
}
