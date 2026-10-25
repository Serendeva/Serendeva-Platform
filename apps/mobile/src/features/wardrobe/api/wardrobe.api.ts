import { api, type Page } from '../../../core/api/client';
import { searchTermOf } from '../utils/filters';
import type {
  Garment,
  GarmentChanges,
  GarmentFilter,
  NewGarment,
  WardrobeAnalysis,
  WardrobeStats,
} from '../types';

/** Items per request. The API's default is 20 and its cap 100; 30 fills a phone grid twice over. */
export const WARDROBE_PAGE_SIZE = 30;

/** An upload carries a ~1 MB photo, often over mobile data — allow longer than a plain request. */
const UPLOAD_TIMEOUT_MS = 60_000;

/** Wardrobe endpoints (API_DESIGN.md §4). */
export const wardrobeApi = {
  list: (
    filter: GarmentFilter,
    page: number,
    signal?: AbortSignal,
  ): Promise<Page<Garment>> =>
    api.getPage<Garment>('/wardrobe/garments', {
      signal,
      query: {
        category: filter.category,
        // Only ever send `true`: "not favourites only" means no filter, not "non-favourites".
        isFavorite: filter.favoritesOnly ? true : undefined,
        style: filter.style,
        season: filter.season,
        // An empty `search` is a 400, so a blank box leaves the parameter out.
        search: searchTermOf(filter.search ?? ''),
        sort: filter.sort,
        order: filter.order,
        page,
        pageSize: WARDROBE_PAGE_SIZE,
      },
    }),

  get: (id: string, signal?: AbortSignal): Promise<Garment> =>
    api.get<Garment>(`/wardrobe/garments/${encodeURIComponent(id)}`, {
      signal,
    }),

  stats: (signal?: AbortSignal): Promise<WardrobeStats> =>
    api.get<WardrobeStats>('/wardrobe/stats', { signal }),

  /** The closet insights, worked out by the API from the caller's own garments (throttled to 30 a minute). */
  analysis: (signal?: AbortSignal): Promise<WardrobeAnalysis> =>
    api.get<WardrobeAnalysis>('/wardrobe/analysis', { signal }),

  /** Uploads the photo; the API answers 202 with the garment already in PROCESSING. */
  create: (input: NewGarment): Promise<Garment> => {
    const form = new FormData();
    // React Native's FormData streams a local file given as { uri, name, type }.
    form.append('image', {
      uri: input.photo.uri,
      name: input.photo.fileName,
      type: input.photo.mimeType,
    } as unknown as Blob);
    if (input.name) form.append('name', input.name);
    if (input.category) form.append('category', input.category);
    if (input.style) form.append('style', input.style);
    return api.post<Garment>('/wardrobe/garments', form, {
      timeoutMs: UPLOAD_TIMEOUT_MS,
    });
  },

  /** Changes only the fields given: the API treats an absent field as "leave it". */
  update: (id: string, changes: GarmentChanges): Promise<Garment> =>
    api.patch<Garment>(`/wardrobe/garments/${encodeURIComponent(id)}`, changes),

  setFavorite: (id: string, isFavorite: boolean): Promise<Garment> =>
    api.patch<Garment>(`/wardrobe/garments/${encodeURIComponent(id)}`, {
      isFavorite,
    }),

  /** Deletes the garment and its photos (the API removes the stored files first). */
  remove: (id: string): Promise<void> =>
    api.delete(`/wardrobe/garments/${encodeURIComponent(id)}`),
};
