import { z } from 'zod';
import { paginationQuerySchema } from './api';
import { OCCASION } from './enums';
import type { GarmentCategory, GarmentStatus, Occasion, OutfitSource } from './enums';
import { booleanish } from './zod-helpers';

// Cross-repo recommendation payloads live in ./contracts.ts; this file is the client-facing API.

export const OUTFIT_MAX_ITEMS = 12;

/** A manual outfit built from the caller's own wardrobe garments, in the order given. */
export const createOutfitSchema = z
  .object({
    garmentIds: z
      .array(z.string().min(1))
      .min(1)
      .max(OUTFIT_MAX_ITEMS)
      .refine((ids) => new Set(ids).size === ids.length, { message: 'garmentIds must be unique' }),
    name: z.string().trim().min(1).max(80).optional(),
    occasion: z.nativeEnum(OCCASION).optional(),
  })
  .strict();
export type CreateOutfitInput = z.infer<typeof createOutfitSchema>;

export const outfitListQuerySchema = paginationQuerySchema
  .extend({
    occasion: z.nativeEnum(OCCASION).optional(),
    isSaved: booleanish.optional(),
  })
  .strict();
export type OutfitListQuery = z.infer<typeof outfitListQuerySchema>;

export interface OutfitItemGarmentView {
  readonly id: string;
  readonly name: string | null;
  readonly status: GarmentStatus;
  readonly thumbnailUrl: string | null;
  readonly processedImageUrl: string | null;
}

export interface OutfitItemResponse {
  readonly id: string;
  readonly category: GarmentCategory;
  /** Null for vendor catalog items (shown by `catalogItemId` only until catalogs ship). */
  readonly garment: OutfitItemGarmentView | null;
  readonly catalogItemId: string | null;
}

export interface OutfitResponse {
  readonly id: string;
  readonly name: string | null;
  readonly occasion: Occasion | null;
  readonly source: OutfitSource;
  readonly matchScore: number | null;
  readonly isSaved: boolean;
  readonly isGenerated: boolean;
  readonly previewUrl: string | null;
  readonly createdAt: string;
  readonly items: readonly OutfitItemResponse[];
}
