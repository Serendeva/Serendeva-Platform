import {
  buildPaginationMeta,
  createScheduleEntrySchema,
  listScheduleQuerySchema,
  MAX_FUTURE_SCHEDULE_ENTRIES,
  type CalendarEvent,
  type OutfitResponse,
  type ScheduleEntry,
} from '@serendeva/types';
import { fail, ok, respond, type FakeResponse } from './http';

/** What the schedule routes read and change in the fake backend's state. */
export interface ScheduleWorld {
  schedule: ScheduleEntry[];
  events: CalendarEvent[];
  suggestions: { outfits: OutfitResponse[] };
  nextId: number;
}

const HOUR_MS = 60 * 60 * 1000;
/** Far more than any event in a test; keeps the hourly walk below bounded. */
const MAX_WALK_DAYS = 100;

/** The device's IANA zone: where events made on this phone are lived. */
export function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * The days an event covers in its own zone, worked out the plain way (an hourly walk, one
 * `toLocaleDateString('en-CA')` per step) so it shares nothing with the app's own util.
 */
export function zoneDaysOf(event: CalendarEvent): string[] {
  const zone = event.timezone ?? 'UTC';
  const start = new Date(event.startAt);
  const lastMoment =
    event.endAt !== null && new Date(event.endAt) > start
      ? new Date(new Date(event.endAt).getTime() - 1)
      : start;
  const days: string[] = [];
  for (
    let t = start.getTime();
    t <= lastMoment.getTime() && days.length < MAX_WALK_DAYS;
    t += HOUR_MS
  ) {
    const day = new Date(t).toLocaleDateString('en-CA', { timeZone: zone });
    if (!days.includes(day)) days.push(day);
  }
  const lastDay = lastMoment.toLocaleDateString('en-CA', { timeZone: zone });
  if (!days.includes(lastDay)) days.push(lastDay);
  return days;
}

export function entryFor(
  scheduleId: string,
  outfit: OutfitResponse,
  date: string,
  calendarEventId: string | null,
  notes: string | null = null,
): ScheduleEntry {
  return {
    scheduleId,
    date,
    notes,
    calendarEventId,
    outfit: {
      id: outfit.id,
      name: outfit.name,
      occasion: outfit.occasion,
      matchScore: outfit.matchScore,
      previewUrl: outfit.previewUrl,
    },
  };
}

/** `sch_1`: "Smart casual" planned for the team offsite, on the day it falls on in its zone. */
export function seedSchedule(
  events: readonly CalendarEvent[],
  outfits: readonly OutfitResponse[],
): ScheduleEntry[] {
  const offsite = events.find(event => event.id === 'evt_offsite');
  const smart = outfits.find(outfit => outfit.id === 'out_smart');
  if (!offsite || !smart) return [];
  const [date] = zoneDaysOf(offsite);
  return date ? [entryFor('sch_1', smart, date, offsite.id)] : [];
}

/** Three outfits the person kept, for the picker; the first is the one `sch_1` points at. */
export function savedOutfitsFrom(
  outfits: readonly OutfitResponse[],
): OutfitResponse[] {
  const extra = (
    id: string,
    name: string,
    occasion: NonNullable<OutfitResponse['occasion']>,
  ): OutfitResponse => {
    const [template] = outfits;
    if (!template) throw new Error('There is no outfit to copy from');
    return { ...template, id, name, occasion, matchScore: null, isSaved: true };
  };
  return [
    ...outfits.map(outfit =>
      outfit.id === 'out_smart' ? { ...outfit, isSaved: true } : outfit,
    ),
    extra('out_saved_dinner', 'Dinner look', 'CASUAL_OUTING'),
    extra('out_saved_weekend', 'Weekend look', 'DAILY'),
  ];
}

function notFound(code: string, message: string): FakeResponse {
  return fail(404, code, message);
}

/** The `/schedule` routes; null when the request is not one of them. */
export function routeSchedule(
  world: ScheduleWorld,
  method: string,
  path: string,
  query: URLSearchParams,
  body: unknown,
): FakeResponse | null {
  if (path === '/schedule' && method === 'POST') {
    const input = createScheduleEntrySchema.safeParse(body);
    if (!input.success) {
      return fail(400, 'VALIDATION_ERROR', 'Validation failed');
    }
    const { outfitId, date, notes } = input.data;
    const calendarEventId = input.data.calendarEventId ?? null;
    const outfit = world.suggestions.outfits.find(o => o.id === outfitId);
    if (!outfit) {
      return notFound('OUTFIT_NOT_FOUND', "Outfit doesn't exist or not owned.");
    }
    if (calendarEventId !== null) {
      const event = world.events.find(e => e.id === calendarEventId);
      if (!event) return notFound('CALENDAR_EVENT_NOT_FOUND', 'No such event.');
      if (!zoneDaysOf(event).includes(date)) {
        return fail(
          400,
          'SCHEDULE_DATE_OUTSIDE_EVENT',
          'That date is not part of the event.',
        );
      }
    }
    const taken = world.schedule.find(
      entry =>
        entry.calendarEventId === calendarEventId &&
        (calendarEventId !== null || entry.date === date),
    );
    if (taken) {
      return taken.outfit.id === outfitId && taken.date === date
        ? ok(taken)
        : fail(409, 'SCHEDULE_SLOT_TAKEN', 'That slot already has an outfit.');
    }
    const today = new Date().toISOString().slice(0, 10);
    const upcoming = world.schedule.filter(entry => entry.date >= today);
    if (upcoming.length >= MAX_FUTURE_SCHEDULE_ENTRIES) {
      return fail(409, 'SCHEDULE_LIMIT_EXCEEDED', 'Too many planned outfits.');
    }
    const created = entryFor(
      `sch_new_${world.nextId++}`,
      outfit,
      date,
      calendarEventId,
      notes ?? null,
    );
    world.schedule = [...world.schedule, created];
    return respond(201, { success: true, data: created });
  }

  if (path === '/schedule' && method === 'GET') {
    const input = listScheduleQuerySchema.safeParse(
      Object.fromEntries(query.entries()),
    );
    if (!input.success) {
      return fail(400, 'VALIDATION_ERROR', 'Validation failed');
    }
    const { from, to, page, pageSize } = input.data;
    const inRange = world.schedule
      .filter(entry => entry.date >= from && entry.date <= to)
      .map((entry, index) => ({ entry, index }))
      .sort(
        (a, b) => a.entry.date.localeCompare(b.entry.date) || a.index - b.index,
      )
      .map(({ entry }) => entry);
    return ok(inRange.slice((page - 1) * pageSize, page * pageSize), {
      pagination: buildPaginationMeta(page, pageSize, inRange.length),
    });
  }

  const match = /^\/schedule\/([^/]+)$/.exec(path);
  if (match && method === 'DELETE') {
    const id = decodeURIComponent(match[1] ?? '');
    if (!world.schedule.some(entry => entry.scheduleId === id)) {
      return notFound('SCHEDULE_NOT_FOUND', 'No such planned outfit.');
    }
    world.schedule = world.schedule.filter(entry => entry.scheduleId !== id);
    return respond(204);
  }
  return null;
}
