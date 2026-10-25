import type {
  GarmentCategory,
  GarmentResponse,
  GarmentSortKey,
  GarmentStyle,
  ListGarmentsQuery,
  Season,
  UpdateGarmentInput,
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
 * What narrows and orders `GET /wardrobe/garments`. `search` is already trimmed and valid
 * (see `searchTermOf`); `sort` and `order` are left out for the API's own default, newest first.
 */
export interface GarmentFilter {
  readonly category?: GarmentCategory;
  readonly favoritesOnly?: boolean;
  readonly search?: string;
  readonly style?: GarmentStyle;
  readonly season?: Season;
  readonly sort?: GarmentSortKey;
  readonly order?: ListGarmentsQuery['order'];
}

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

/**
 * What an edit can send: the name, category and style. Each is only ever set to a new value
 * (the API cannot clear any of them), and season is left out because `GarmentResponse` does not
 * return it, so the app could not show what it would be changing.
 */
export type GarmentChanges = Pick<
  UpdateGarmentInput,
  'name' | 'category' | 'style'
>;

export type WardrobeLayout = 'grid' | 'list';
