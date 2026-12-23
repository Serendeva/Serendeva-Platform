import type {
  DailySuggestionsQueuedResponse,
  JobResponse,
  OutfitResponse,
  WearEntryResponse,
} from '@serendeva/types';
import { api, type Page } from '../../../../core/api/client';

const SAVED_PAGE_SIZE = 20;
/** The API's largest page: one request covers the newest hundred kept outfits. */
export const LOOKUP_PAGE_SIZE = 100;

/**
 * `GET /outfits/suggestions/daily` and `POST /outfits/suggestions/event` answer 200 with the outfits,
 * or 202 with the job making them.
 */
export type DailyAnswer =
  readonly OutfitResponse[] | DailySuggestionsQueuedResponse;

export class OutfitRemoteDataSource {
  dailySuggestions(signal?: AbortSignal): Promise<DailyAnswer> {
    return api.get<DailyAnswer>('/outfits/suggestions/daily', { signal });
  }

  /** Asking again while a run is being made reuses it; a finished set is kept for the event. */
  eventSuggestions(
    calendarEventId: string,
    signal?: AbortSignal,
  ): Promise<DailyAnswer> {
    return api.post<DailyAnswer>(
      '/outfits/suggestions/event',
      { calendarEventId },
      { signal },
    );
  }

  /** The job a 202 named: reading it never starts a run, unlike asking for the suggestions. */
  job(jobId: string, signal?: AbortSignal): Promise<JobResponse> {
    return api.get<JobResponse>(`/jobs/${encodeURIComponent(jobId)}`, {
      signal,
    });
  }

  save(outfitId: string): Promise<OutfitResponse> {
    return api.post<OutfitResponse>(
      `/outfits/${encodeURIComponent(outfitId)}/save`,
    );
  }

  get(outfitId: string, signal?: AbortSignal): Promise<OutfitResponse> {
    return api.get<OutfitResponse>(`/outfits/${encodeURIComponent(outfitId)}`, {
      signal,
    });
  }

  savedPage(
    page: number,
    signal?: AbortSignal,
    pageSize = SAVED_PAGE_SIZE,
  ): Promise<Page<OutfitResponse>> {
    return api.getPage<OutfitResponse>('/outfits', {
      query: { isSaved: true, page, pageSize },
      signal,
    });
  }

  /** `POST /outfits` keeps what it creates (`isSaved: true`). */
  create(
    garmentIds: readonly string[],
    name: string | undefined,
  ): Promise<OutfitResponse> {
    return api.post<OutfitResponse>('/outfits', { garmentIds, name });
  }

  remove(outfitId: string): Promise<void> {
    return api.delete(`/outfits/${encodeURIComponent(outfitId)}`);
  }

  /** 201 for a new wear, 200 for the one already recorded today: either way it is recorded once. */
  wear(outfitId: string): Promise<WearEntryResponse> {
    return api.post<WearEntryResponse>(
      `/outfits/${encodeURIComponent(outfitId)}/wear`,
    );
  }

  /** One-item page of the saved outfits: only its `pagination.total` is wanted. */
  async savedCount(signal?: AbortSignal): Promise<number> {
    const page = await api.getPage<OutfitResponse>('/outfits', {
      query: { isSaved: true, pageSize: 1 },
      signal,
    });
    return page.pagination?.total ?? page.items.length;
  }
}
