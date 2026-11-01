import type {
  CalendarConnectionStatus,
  CalendarEvent,
  CalendarEventOutfit,
  GoogleCalendarSyncResult,
} from '@serendeva/types';
import { api } from '../../../../core/api/client';
import type {
  EventDraft,
  EventRange,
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

  async plannedOutfits(
    eventId: string,
    signal?: AbortSignal,
  ): Promise<readonly CalendarEventOutfit[]> {
    const page = await api.getPage<CalendarEventOutfit>(
      `/calendar/events/${encodeURIComponent(eventId)}/outfits`,
      { query: { pageSize: PAGE_SIZE }, signal },
    );
    return page.items;
  }
}
