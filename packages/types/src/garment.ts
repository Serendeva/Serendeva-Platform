import { z } from 'zod';
import type { GarmentCategory, GarmentStatus, GarmentStyle } from './enums';
import { GARMENT_CATEGORY, GARMENT_STYLE, SEASON } from './enums';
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
