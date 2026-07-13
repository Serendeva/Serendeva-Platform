import { z } from 'zod';
import { GARMENT_CATEGORY, GARMENT_STYLE, SEASON } from './enums';

export const createGarmentSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  category: z.nativeEnum(GARMENT_CATEGORY).optional(),
  style: z.nativeEnum(GARMENT_STYLE).optional(),
  season: z.array(z.nativeEnum(SEASON)).optional(),
  isFavorite: z.boolean().optional(),
});
export type CreateGarmentInput = z.infer<typeof createGarmentSchema>;

export const updateGarmentSchema = createGarmentSchema.partial();
export type UpdateGarmentInput = z.infer<typeof updateGarmentSchema>;

export const garmentFilterSchema = z.object({
  category: z.nativeEnum(GARMENT_CATEGORY).optional(),
  style: z.nativeEnum(GARMENT_STYLE).optional(),
  season: z.nativeEnum(SEASON).optional(),
  isFavorite: z.coerce.boolean().optional(),
});
export type GarmentFilter = z.infer<typeof garmentFilterSchema>;
