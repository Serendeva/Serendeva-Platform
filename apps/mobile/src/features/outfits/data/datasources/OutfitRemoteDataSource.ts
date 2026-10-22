import type {
  DailySuggestionsQueuedResponse,
  OutfitResponse,
  WearEntryResponse,
} from '@serendeva/types';
import { api, type Page } from '../../../../core/api/client';

const SAVED_PAGE_SIZE = 20;

/** `GET /outfits/suggestions/daily` answers 200 with the outfits, or 202 with the job making them. */
export type DailyAnswer =
  readonly OutfitResponse[] | DailySuggestionsQueuedResponse;

export class OutfitRemoteDataSource {
  dailySuggestions(signal?: AbortSignal): Promise<DailyAnswer> {
    return api.get<DailyAnswer>('/outfits/suggestions/daily', { signal });
  }

  save(outfitId: string): Promise<OutfitResponse> {
    return api.post<OutfitResponse>(
      `/outfits/${encodeURIComponent(outfitId)}/save`,
    );
  }

  savedPage(page: number, signal?: AbortSignal): Promise<Page<OutfitResponse>> {
    return api.getPage<OutfitResponse>('/outfits', {
      query: { isSaved: true, page, pageSize: SAVED_PAGE_SIZE },
      signal,
    });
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
