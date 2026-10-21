// B2B analytics types — HTTP shapes for the vendor dashboard and event ingest.
// Aggregates are k-anonymized (k >= 20) before leaving the platform (DATA_LIFECYCLE.md §6): a bucket
// below the floor is `suppressed` and carries no numbers at all. The types cannot stop differencing
// (a visible total minus the visible parts gives a lone hidden part): the analytics module must
// also apply complementary suppression, see DATA_LIFECYCLE.md §6.
import { z } from 'zod';
import { CATALOG_EVENT_TYPE, GARMENT_CATEGORY, OCCASION } from './enums';

/** Buckets derived from fewer than this many distinct users in the period are suppressed. */
export const ANALYTICS_K_ANONYMITY_MIN = 20;

export const CATALOG_EVENT_SOURCE = {
  RECOMMENDATION: 'RECOMMENDATION',
  TRY_ON: 'TRY_ON',
  BROWSE: 'BROWSE',
} as const;
export type CatalogEventSource = (typeof CATALOG_EVENT_SOURCE)[keyof typeof CATALOG_EVENT_SOURCE];

/** Coarse context only — `.strict()` so nothing else (least of all body data) can ride along. */
export const trackCatalogEventSchema = z
  .object({
    catalogItemId: z.string(),
    type: z.nativeEnum(CATALOG_EVENT_TYPE),
    context: z
      .object({
        occasion: z.nativeEnum(OCCASION).optional(),
        source: z.nativeEnum(CATALOG_EVENT_SOURCE).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type TrackCatalogEventInput = z.infer<typeof trackCatalogEventSchema>;

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected a month like 2026-07');

export const vendorAnalyticsQuerySchema = z.object({ period: periodSchema.optional() });
export type VendorAnalyticsQuery = z.infer<typeof vendorAnalyticsQuerySchema>;

/**
 * A bucket is either visible (identity + counts) or suppressed (identity only). The suppressed
 * variant has no count fields, and Zod strips unknown keys on parse, so numbers a producer leaves on
 * a suppressed bucket are dropped rather than passed on.
 */
const suppressible = <I extends z.ZodRawShape, C extends z.ZodRawShape>(identity: I, counts: C) =>
  z.discriminatedUnion('suppressed', [
    z.object({ suppressed: z.literal(true), ...identity }),
    z.object({ suppressed: z.literal(false), ...identity, ...counts }),
  ]);

export const vendorAnalyticsResponseSchema = z.object({
  period: periodSchema,
  totals: suppressible(
    {},
    {
      impressions: z.number().int().nonnegative(),
      clicks: z.number().int().nonnegative(),
      clickThroughRate: z.number().nonnegative(),
    },
  ),
  topCategories: z.array(
    suppressible(
      { category: z.nativeEnum(GARMENT_CATEGORY) },
      { impressions: z.number().int().nonnegative(), clicks: z.number().int().nonnegative() },
    ),
  ),
  sizeDistribution: z.array(
    suppressible({ size: z.string() }, { share: z.number().min(0).max(100) }),
  ),
});
export type VendorAnalyticsResponse = z.infer<typeof vendorAnalyticsResponseSchema>;
