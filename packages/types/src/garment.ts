import { z } from 'zod';
import type { GarmentCategory, GarmentStatus, GarmentStyle } from './enums';
import { GARMENT_CATEGORY, GARMENT_STYLE, SEASON } from './enums';
import { paginationQuerySchema } from './api';

/**
 * A real boolean OR the exact string/numeric-string forms a query string or
 * multipart field can carry, mapped explicitly. Deliberately NOT `z.coerce.boolean()`:
 * `Boolean("false") === true` in JS, so that coercion silently inverts `isFavorite=false`
 * (see PROGRESS.md's 2026-08 wardrobe fix wave). Any other string is left to fail
 * validation rather than being truthy-coerced.
 */
const booleanish = z.union([
  z.boolean(),
  z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1'),
]);

export const createGarmentSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  category: z.nativeEnum(GARMENT_CATEGORY).optional(),
  style: z.nativeEnum(GARMENT_STYLE).optional(),
  season: z.array(z.nativeEnum(SEASON)).optional(),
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

export const listGarmentsQuerySchema = garmentFilterSchema.merge(paginationQuerySchema).extend({
  sort: z.enum(['createdAt', 'lastWornAt']).default('createdAt'),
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
