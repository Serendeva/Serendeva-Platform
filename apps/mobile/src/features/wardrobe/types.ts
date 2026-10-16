import type {
  GarmentCategory,
  GarmentStatus,
  GarmentStyle,
} from '@serendeva/types';

/**
 * A garment as the API returns it (`GET /wardrobe/garments`, API_DESIGN.md §4).
 * `@serendeva/types` has the request schemas but no response type yet; when it gains one,
 * this should be replaced by that.
 *
 * Name, category, style and colour are null until the user or the AI fills them in — a
 * freshly uploaded photo has none of them.
 */
export interface Garment {
  readonly id: string;
  readonly name: string | null;
  readonly category: GarmentCategory | null;
  readonly style: GarmentStyle | null;
  /** `#RRGGBB` */
  readonly primaryColor: string | null;
  /** Signed URLs — valid for about an hour, never to be stored. */
  readonly processedImageUrl: string | null;
  readonly thumbnailUrl: string | null;
  readonly wearCount: number;
  /** ISO-8601 */
  readonly lastWornAt: string | null;
  readonly isFavorite: boolean;
  readonly status: GarmentStatus;
}

export interface GarmentFilter {
  readonly category?: GarmentCategory;
  readonly favoritesOnly?: boolean;
}

/** `GET /wardrobe/stats` — what the category tabs need for their counts. */
export interface WardrobeStats {
  readonly totalCount: number;
  /** Keyed by category, plus `UNCATEGORIZED` for garments the AI has not classified yet. */
  readonly byCategory: Readonly<
    Partial<Record<GarmentCategory | 'UNCATEGORIZED', number>>
  >;
}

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
