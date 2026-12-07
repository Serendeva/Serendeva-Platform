import { z } from 'zod';
import { paginationQuerySchema } from './api';
import { OCCASION } from './enums';
import type { GarmentCategory, GarmentStatus, Occasion, OutfitSource } from './enums';
import { booleanish } from './zod-helpers';

// Cross-repo recommendation payloads live in ./contracts.ts; this file is the client-facing API.

export const OUTFIT_MAX_ITEMS = 12;

/** At least one character that is not whitespace, zero-width, BOM or a control character. */
const VISIBLE_CHARACTER = /[^\s\u200B-\u200D\u2060\uFEFF\p{Cc}]/u;

/** A manual outfit built from the caller's own wardrobe garments, in the order given. */
export const createOutfitSchema = z
  .object({
    garmentIds: z
      .array(z.string().min(1))
      .min(1)
      .max(OUTFIT_MAX_ITEMS)
      .refine((ids) => new Set(ids).size === ids.length, { message: 'garmentIds must be unique' }),
    name: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .refine((name) => VISIBLE_CHARACTER.test(name), {
        message: 'name must contain a visible character',
      })
      .optional(),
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

/** Optional feedback when marking an outfit as worn (one entry per outfit per UTC day). */
export const wearOutfitSchema = z
  .object({
    rating: z.number().int().min(1).max(5).optional(),
    notes: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type WearOutfitInput = z.infer<typeof wearOutfitSchema>;

/** One entry of the wear history. */
export interface WearEntryResponse {
  readonly id: string;
  readonly outfitId: string;
  readonly wornAt: string;
  readonly rating: number | null;
  readonly notes: string | null;
}

/** `GET /outfits/suggestions/daily`: `refresh` skips today's cached run and starts a new one. */
export const dailySuggestionsQuerySchema = z.object({ refresh: booleanish.optional() }).strict();
export type DailySuggestionsQuery = z.infer<typeof dailySuggestionsQuerySchema>;

/**
 * `POST /outfits/suggestions/event`: suggestions for one calendar event. `refresh` skips the finished
 * set kept for that event and starts a new run.
 */
export const eventSuggestionsBodySchema = z
  .object({
    calendarEventId: z.string().trim().min(1).max(64),
    refresh: z.boolean().optional(),
  })
  .strict();
export type EventSuggestionsBody = z.infer<typeof eventSuggestionsBodySchema>;

/** `GET /outfits/suggestions/daily` answers 202 with this while the AI worker is still choosing. */
export interface DailySuggestionsQueuedResponse {
  readonly jobId: string;
}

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
  /** Why the outfit was suggested; null for manual outfits. */
  readonly reasoning?: string | null;
  readonly modelVersion?: string | null;
  readonly items: readonly OutfitItemResponse[];
}
