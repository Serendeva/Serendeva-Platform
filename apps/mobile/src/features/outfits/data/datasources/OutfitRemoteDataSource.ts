import type {
  DailySuggestionsQueuedResponse,
  OutfitResponse,
} from '@serendeva/types';
import { api } from '../../../../core/api/client';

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

  /** One-item page of the saved outfits: only its `pagination.total` is wanted. */
  async savedCount(signal?: AbortSignal): Promise<number> {
    const page = await api.getPage<OutfitResponse>('/outfits', {
      query: { isSaved: true, pageSize: 1 },
      signal,
    });
    return page.pagination?.total ?? page.items.length;
  }
}
