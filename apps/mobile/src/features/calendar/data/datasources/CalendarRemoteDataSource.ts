import type {
  CalendarConnectionStatus,
  CalendarEvent,
  CalendarEventOutfit,
  GoogleCalendarSyncResult,
} from '@serendeva/types';
import { api } from '../../../../core/api/client';
import type { EventRange } from '../../domain/entities/CalendarEvent';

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
