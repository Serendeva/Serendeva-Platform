// Vendor / B2B types & Zod schemas (Stage 2). HTTP shapes for API_DESIGN.md §9; the worker side of
// catalog processing is `catalog:process` in contracts.ts. Vendor-facing shapes never carry
// consumer-private data (SECURITY.md NFR-14) and money travels as a decimal string, never a float.
import { z } from 'zod';
import { paginationQuerySchema } from './api';
import { GARMENT_CATEGORY, GARMENT_STYLE } from './enums';
import { booleanish } from './zod-helpers';

/** Decimal money on the wire: up to 8 integer digits and 2 decimals, e.g. "49.90". */
const moneySchema = z
  .string()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, 'Expected a decimal amount like 49.90');

/**
 * A link shown to shoppers or vendors. Parsed, so scheme case and odd spellings cannot slip past a
 * string-prefix check, and stored in its canonical form. Only https, and no embedded credentials
 * (`https://good.com@evil.com` reads as good.com but goes to evil.com). Written without `.refine`
 * after `.url()`: Zod keeps running refinements on a failed `.url()`, and `new URL` would throw.
 */
const httpsUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .transform((value, ctx) => {
    let parsed: URL | null = null;
    try {
      parsed = new URL(value);
    } catch {
      // falls through to the issue below
    }
    if (parsed?.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Expected an https link' });
      return z.NEVER;
    }
    return parsed.href;
  });

const currencySchema = z.string().regex(/^[A-Z]{3}$/, 'Expected an ISO 4217 code like USD');

export const registerVendorSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    contactEmail: z.string().email().toLowerCase(),
    websiteUrl: httpsUrlSchema.optional(),
  })
  .strict();
export type RegisterVendorInput = z.infer<typeof registerVendorSchema>;

export const vendorResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  logoUrl: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  contactEmail: z.string(),
  isVerified: z.boolean(),
  isActive: z.boolean(),
  /** When the current API key was made (BL-141); null when there is none. Never the key itself. */
  apiKeyCreatedAt: z.string().datetime().nullable(),
});
export type VendorResponse = z.infer<typeof vendorResponseSchema>;

// `PUT /vendors/me/catalog/:id` replaces every field, so it takes the same body as create. The photo
// is a multipart file field next to these fields, like garment upload.
export const createCatalogItemSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().max(2000).optional(),
    category: z.nativeEnum(GARMENT_CATEGORY),
    style: z.nativeEnum(GARMENT_STYLE).optional(),
    price: moneySchema,
    currency: currencySchema.default('USD'),
    productUrl: httpsUrlSchema,
    primaryColor: z.string().max(32).optional(),
    // A multipart field sent once arrives as a bare string, not an array (same as garment `season`).
    availableSizes: z
      .preprocess(
        (v) => (typeof v === 'string' ? [v] : v),
        z
          .array(z.string().trim().min(1).max(16))
          .max(20)
          .transform((sizes) => [...new Set(sizes)]),
      )
      .default([]),
    inStock: booleanish.default(true),
    estimatedDeliveryDays: z.coerce.number().int().min(1).max(365).optional(),
    // Opt in to the optional 3D step of `catalog:process`.
    generate3d: booleanish.default(false),
  })
  .strict();
export type CreateCatalogItemInput = z.infer<typeof createCatalogItemSchema>;

// `PATCH` is for partial updates such as stock or price; an empty patch is a client bug.
export const patchCatalogItemSchema = createCatalogItemSchema
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, 'Provide at least one field to update');
export type PatchCatalogItemInput = z.infer<typeof patchCatalogItemSchema>;

export const listCatalogQuerySchema = paginationQuerySchema.extend({
  category: z.nativeEnum(GARMENT_CATEGORY).optional(),
  isActive: booleanish.optional(),
});
export type ListCatalogQuery = z.infer<typeof listCatalogQuerySchema>;

export const catalogItemResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  category: z.nativeEnum(GARMENT_CATEGORY),
  style: z.nativeEnum(GARMENT_STYLE).nullable(),
  price: moneySchema,
  currency: currencySchema,
  productUrl: z.string(),
  // Signed at read time from the stored R2 key; keys themselves never leave the server.
  imageUrl: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  primaryColor: z.string().nullable(),
  availableSizes: z.array(z.string()),
  inStock: z.boolean(),
  estimatedDeliveryDays: z.number().int().nullable(),
  isActive: z.boolean(),
  has3dAsset: z.boolean(),
});
export type CatalogItemResponse = z.infer<typeof catalogItemResponseSchema>;

/**
 * A vendor's own sizing: for each size label, the body dimensions (cm) it is cut for. It is the
 * vendor's data about the vendor's clothes — no consumer measurement ever flows back into it.
 */
export const sizeChartMeasurementSchema = z.enum([
  'chestCm',
  'waistCm',
  'hipsCm',
  'shoulderWidthCm',
  'armLengthCm',
  'inseamCm',
  'neckCircCm',
]);

export const uploadSizeChartSchema = z
  .object({
    category: z.nativeEnum(GARMENT_CATEGORY),
    sizeMap: z
      .record(
        z.string().min(1).max(16),
        z
          .record(sizeChartMeasurementSchema, z.number().positive().max(400))
          .refine((m) => Object.keys(m).length > 0, 'Each size needs at least one measurement'),
      )
      .refine((map) => Object.keys(map).length > 0, 'Provide at least one size')
      .refine((map) => Object.keys(map).length <= 20, 'At most 20 sizes per chart'),
  })
  .strict();
export type UploadSizeChartInput = z.infer<typeof uploadSizeChartSchema>;

/** Returned once, at creation; only the hash is stored, so it can never be shown again. */
export const vendorApiKeyCreatedSchema = z.object({
  apiKey: z.string(),
  createdAt: z.string().datetime(),
});
export type VendorApiKeyCreated = z.infer<typeof vendorApiKeyCreatedSchema>;
