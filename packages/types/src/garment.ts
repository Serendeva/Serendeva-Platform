import { z } from 'zod';
import type { GarmentCategory, GarmentStatus, GarmentStyle } from './enums';
import { GARMENT_CATEGORY, GARMENT_STATUS, GARMENT_STYLE, SEASON } from './enums';
import { paginationQuerySchema } from './api';
import { booleanish } from './zod-helpers';

export const createGarmentSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  category: z.nativeEnum(GARMENT_CATEGORY).optional(),
  style: z.nativeEnum(GARMENT_STYLE).optional(),
  // A multipart form field repeated once arrives as a bare string, not an array.
  season: z
    .preprocess((v) => (typeof v === 'string' ? [v] : v), z.array(z.nativeEnum(SEASON)))
    .optional(),
  isFavorite: booleanish.optional(),
});
export type CreateGarmentInput = z.infer<typeof createGarmentSchema>;

export const updateGarmentSchema = createGarmentSchema.partial();
export type UpdateGarmentInput = z.infer<typeof updateGarmentSchema>;

export const garmentFilterSchema = z.object({
  category: z.nativeEnum(GARMENT_CATEGORY).optional(),
  style: z.nativeEnum(GARMENT_STYLE).optional(),
  season: z.nativeEnum(SEASON).optional(),
  isFavorite: booleanish.optional(),
});
export type GarmentFilter = z.infer<typeof garmentFilterSchema>;

/** Longest `search` term, counted after trimming. */
export const GARMENT_SEARCH_MAX_LENGTH = 60;

export const GARMENT_SORT_KEYS = ['createdAt', 'lastWornAt', 'wearCount', 'name'] as const;
export type GarmentSortKey = (typeof GARMENT_SORT_KEYS)[number];

/**
 * `GET /wardrobe/garments` query. `search` is a case-insensitive substring of the garment name,
 * trimmed; an empty or whitespace-only value is rejected (400), not ignored, and `%` / `_` are plain
 * characters. A NUL byte is rejected because Postgres cannot store or compare it.
 */
export const garmentSearchSchema = z
  .string()
  .trim()
  .min(1)
  .max(GARMENT_SEARCH_MAX_LENGTH)
  .refine((value) => !value.includes('\u0000'), { message: 'must not contain a NUL byte' });

export const listGarmentsQuerySchema = garmentFilterSchema.merge(paginationQuerySchema).extend({
  search: garmentSearchSchema.optional(),
  sort: z.enum(GARMENT_SORT_KEYS).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type ListGarmentsQuery = z.infer<typeof listGarmentsQuerySchema>;

export interface GarmentResponse {
  readonly id: string;
  readonly name: string | null;
  readonly category: GarmentCategory | null;
  readonly style: GarmentStyle | null;
  readonly primaryColor: string | null;
  readonly processedImageUrl: string | null;
  readonly thumbnailUrl: string | null;
  readonly wearCount: number;
  readonly lastWornAt: string | Date | null;
  readonly isFavorite: boolean;
  readonly status: GarmentStatus;
}

export interface WardrobeStatsResponse {
  readonly totalCount: number;
  readonly byCategory: Readonly<Record<string, number>>;
  readonly mostWorn: readonly GarmentResponse[];
}

/** A garment is "unworn" once it has gone this many days without a wear (or was never worn). */
export const ANALYSIS_UNWORN_DAYS = 30;
export const ANALYSIS_MOST_WORN_LIMIT = 5;
export const ANALYSIS_FORGOTTEN_LIMIT = 10;
/** `byCategory` / `byStyle` bucket for a READY garment the AI has not (or could not) classify. */
export const UNCATEGORIZED_BUCKET = 'UNCATEGORIZED';
export const UNSTYLED_BUCKET = 'UNSTYLED';

/** The JSON a garment is sent as (signed image URLs, never storage keys). */
export const garmentResponseSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  category: z.nativeEnum(GARMENT_CATEGORY).nullable(),
  style: z.nativeEnum(GARMENT_STYLE).nullable(),
  primaryColor: z.string().nullable(),
  processedImageUrl: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  wearCount: z.number().int().min(0),
  lastWornAt: z.string().nullable(),
  isFavorite: z.boolean(),
  status: z.nativeEnum(GARMENT_STATUS),
});

const count = z.number().int().min(0);

/**
 * `GET /wardrobe/analysis`. Every figure except `totalCount` covers READY garments only.
 * `wornLast30Days + unwornForDays30 === readyCount`.
 */
export const wardrobeAnalysisResponseSchema = z.object({
  totalCount: count,
  readyCount: count,
  favoriteCount: count,
  wornLast30Days: count,
  neverWornCount: count,
  unwornForDays30: count,
  byCategory: z.record(
    z.union([z.nativeEnum(GARMENT_CATEGORY), z.literal(UNCATEGORIZED_BUCKET)]),
    count,
  ),
  byStyle: z.record(z.union([z.nativeEnum(GARMENT_STYLE), z.literal(UNSTYLED_BUCKET)]), count),
  mostWorn: z.array(garmentResponseSchema).max(ANALYSIS_MOST_WORN_LIMIT),
  forgotten: z.array(garmentResponseSchema).max(ANALYSIS_FORGOTTEN_LIMIT),
});
export type WardrobeAnalysisResponse = z.infer<typeof wardrobeAnalysisResponseSchema>;
