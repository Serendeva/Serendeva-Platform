import type {
  GarmentCategory,
  GarmentResponse,
  GarmentStyle,
  UpdateGarmentInput,
  WardrobeStatsResponse,
} from '@serendeva/types';

/**
 * A garment and the wardrobe totals as the API returns them (`GET /wardrobe/garments`,
 * `GET /wardrobe/stats`). Aliases of the shared response types, so web and mobile read the
 * same shape. Name, category, style and colour stay null until the user or the AI fills
 * them in; image URLs are signed and expire after about an hour, so are never stored.
 */
export type Garment = GarmentResponse;

export interface GarmentFilter {
  readonly category?: GarmentCategory;
  readonly favoritesOnly?: boolean;
}

/** `byCategory` also counts `UNCATEGORIZED` garments the AI has not classified yet. */
export type WardrobeStats = WardrobeStatsResponse;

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
