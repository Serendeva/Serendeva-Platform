import {
  createScheduleEntrySchema,
  type CalendarConnectionStatus,
  type CalendarEvent,
  type GoogleCalendarSyncResult,
  type ScheduleEntry,
} from '@serendeva/types';
import { api } from '../../../../core/api/client';
import type {
  EventDraft,
  EventRange,
  PlanRequest,
  ScheduleRange,
} from '../../domain/entities/CalendarEvent';
import { deviceTimeZone } from '../../presentation/utils/dates';

/**
 * The body of `POST` / `PATCH /calendar/events`. A PATCH may clear a field with null, so the same
 * full body serves both. Times go as UTC instants; `timezone` says how the person lives the day.
 */
function eventBody(draft: EventDraft): Record<string, unknown> {
  return {
    title: draft.title.trim(),
    startAt: draft.startsAt.toISOString(),
    endAt: draft.endsAt === null ? null : draft.endsAt.toISOString(),
    isAllDay: draft.isAllDay,
    location: draft.location,
    occasion: draft.occasion,
    dressCode: draft.dressCode,
    timezone: deviceTimeZone(),
  };
}

/** The API caps a page at 100; a month of a person's events fits well within it. */
const PAGE_SIZE = 100;
/** A window never holds more than the API's 400 future entries; five full pages is enough and bounds the loop. */
const MAX_SCHEDULE_PAGES = 5;

export class CalendarRemoteDataSource {
  async events(
    range: EventRange,
    signal?: AbortSignal,
  ): Promise<readonly CalendarEvent[]> {
    const page = await api.getPage<CalendarEvent>('/calendar/events', {
      query: {
        from: range.from,
        to: range.to,
        timezone: range.timezone,
        pageSize: PAGE_SIZE,
      },
      signal,
    });
    return page.items;
  }

  get(eventId: string, signal?: AbortSignal): Promise<CalendarEvent> {
    return api.get<CalendarEvent>(
      `/calendar/events/${encodeURIComponent(eventId)}`,
      { signal },
    );
  }

  create(draft: EventDraft): Promise<CalendarEvent> {
    return api.post<CalendarEvent>('/calendar/events', eventBody(draft));
  }

  update(eventId: string, draft: EventDraft): Promise<CalendarEvent> {
    return api.patch<CalendarEvent>(
      `/calendar/events/${encodeURIComponent(eventId)}`,
      eventBody(draft),
    );
  }

  remove(eventId: string): Promise<void> {
    return api.delete(`/calendar/events/${encodeURIComponent(eventId)}`);
  }

  googleStatus(signal?: AbortSignal): Promise<CalendarConnectionStatus> {
    return api.get<CalendarConnectionStatus>('/calendar/sync/google', {
      signal,
    });
  }

  /** Syncs now, or answers with the Google page where the person must allow it first. */
  googleSync(): Promise<GoogleCalendarSyncResult> {
    return api.post<GoogleCalendarSyncResult>('/calendar/sync/google');
  }

  googleDisconnect(): Promise<void> {
    return api.delete('/calendar/sync/google');
  }

  /** Every entry dated within the range, page after page (at most five pages). */
  async schedule(
    range: ScheduleRange,
    signal?: AbortSignal,
  ): Promise<readonly ScheduleEntry[]> {
    const entries: ScheduleEntry[] = [];
    for (let page = 1; page <= MAX_SCHEDULE_PAGES; page += 1) {
      const result = await api.getPage<ScheduleEntry>('/schedule', {
        query: { from: range.from, to: range.to, page, pageSize: PAGE_SIZE },
        signal,
      });
      entries.push(...result.items);
      if (page >= (result.pagination?.totalPages ?? 1)) break;
    }
    return entries;
  }

  /** `201` for a new entry, `200` for the one already there: both come back as the entry. */
  async createPlan(request: PlanRequest): Promise<ScheduleEntry> {
    const body = createScheduleEntrySchema.parse(request);
    return api.post<ScheduleEntry>('/schedule', body);
  }

  deletePlan(scheduleId: string): Promise<void> {
    return api.delete(`/schedule/${encodeURIComponent(scheduleId)}`);
  }
}
