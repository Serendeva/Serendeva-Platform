import type {
  GarmentCategory,
  GarmentFilter,
  GarmentResponse,
  GarmentSortKey,
  GarmentStyle,
  ListGarmentsQuery,
  WardrobeAnalysisResponse,
  WardrobeStatsResponse,
} from '@serendeva/types';

/**
 * A garment and the wardrobe totals as the API returns them (`GET /wardrobe/garments`,
 * `GET /wardrobe/stats`). Aliases of the shared response types, so web and mobile read the
 * same shape. Name, category, style and colour stay null until the user or the AI fills
 * them in; image URLs are signed and expire after about an hour, so are never stored.
 */
export type Garment = GarmentResponse;

/**
 * What narrows and orders `GET /wardrobe/garments`: the shared filter (category, style, season,
 * favourites) plus the search and sort. `search` is already trimmed and valid (see
 * `searchTermOf`); `sort` and `order` are left out for the API's own default, newest first.
 */
export type WardrobeFilter = Readonly<GarmentFilter> & {
  readonly search?: string;
  readonly sort?: GarmentSortKey;
  readonly order?: ListGarmentsQuery['order'];
};

/** `byCategory` also counts `UNCATEGORIZED` garments the AI has not classified yet. */
export type WardrobeStats = WardrobeStatsResponse;

/**
 * The closet insights (`GET /wardrobe/analysis`): every figure but `totalCount` covers ready
 * garments only, and `wornLast30Days + unwornForDays30 === readyCount`.
 */
export type WardrobeAnalysis = WardrobeAnalysisResponse;

/** The photo part of an upload: a local file the runtime streams as multipart. */
export interface GarmentPhoto {
  readonly uri: string;
  readonly mimeType: string;
  readonly fileName: string;
}

export interface NewGarment {
  readonly photo: GarmentPhoto;
  /** Optional: the API accepts a garment with no name, and it shows as "Untitled item". */
  readonly name?: string;
  /** Omitted when the user leaves it to be detected from the photo. */
  readonly category?: GarmentCategory;
  readonly style?: GarmentStyle;
}

export type WardrobeLayout = 'grid' | 'list';
