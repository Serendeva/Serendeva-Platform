import { z } from 'zod';
import {
  AUTH_EVENT_TYPE,
  AVATAR_STATUS,
  BODY_METRICS_SOURCE,
  GARMENT_CATEGORY,
  GARMENT_STATUS,
  GARMENT_STYLE,
  JOB_STATUS,
  OCCASION,
  OUTFIT_SOURCE,
  ROLES,
  SEASON,
} from './enums';

/**
 * "Download my data" (DATA_LIFECYCLE.md §4): `POST /users/me/data-export` starts an export, the
 * `user:export` platform job writes `tmp/exports/{userId}/{exportId}.json`, and `GET` reports it.
 */
export const DATA_EXPORT_STATUS = {
  PENDING: 'PENDING',
  READY: 'READY',
  FAILED: 'FAILED',
  /** Derived, never stored: a READY export past `expiresAt`. */
  EXPIRED: 'EXPIRED',
} as const;
export type DataExportStatus = (typeof DATA_EXPORT_STATUS)[keyof typeof DATA_EXPORT_STATUS];

/** Version of the file layout below; bump it when a section changes shape (additive keys included). */
export const DATA_EXPORT_VERSION = 1 as const;
/** An export file is deleted this long after it is ready (the R2 lifecycle rule on `tmp/exports/`). */
export const DATA_EXPORT_TTL_DAYS = 7;
/** Exports one account may start per rolling 24 hours (failed ones do not count). */
export const DATA_EXPORT_DAILY_LIMIT = 3;

/** `GET /users/me/data-export` and the `202` of `POST`. The storage key is never part of it. */
export const dataExportStatusResponseSchema = z
  .object({
    id: z.string(),
    status: z.nativeEnum(DATA_EXPORT_STATUS),
    requestedAt: z.string().datetime(),
    readyAt: z.string().datetime().nullable(),
    expiresAt: z.string().datetime().nullable(),
    /** Signed link to the JSON file, valid for 1 hour; present only while `status` is READY. */
    downloadUrl: z.string().nullable(),
  })
  .strict();
export type DataExportStatusResponse = z.infer<typeof dataExportStatusResponseSchema>;

// ── The export file ─────────────────────────────────────────────────────────
// Strict on purpose: the assembler parses its output through this schema before uploading, so a
// column added to a query (a password hash, a token, an IP) fails the export instead of leaking.
// Images are listed as R2 object KEYS (never URLs): a URL baked into a file would outlive its hour.

const iso = z.string().datetime();
const nullableIso = iso.nullable();
const nullableNumber = z.number().nullable();
const nullableString = z.string().nullable();

const fileUserSchema = z
  .object({
    id: z.string(),
    email: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    role: z.nativeEnum(ROLES),
    skinTone: nullableString,
    isVerified: z.boolean(),
    createdAt: iso,
    lastLoginAt: nullableIso,
    linkedAccounts: z.array(z.object({ provider: z.string(), linkedAt: iso }).strict()),
  })
  .strict();

const fileBodyMetricsSchema = z
  .object({
    height: nullableNumber,
    weight: nullableNumber,
    chest: nullableNumber,
    waist: nullableNumber,
    hips: nullableNumber,
    shoulderWidth: nullableNumber,
    armLength: nullableNumber,
    inseam: nullableNumber,
    neckCirc: nullableNumber,
    footLength: nullableNumber,
    footWidth: nullableNumber,
    source: z.nativeEnum(BODY_METRICS_SOURCE),
    confidence: nullableNumber,
    updatedAt: iso,
  })
  .strict();

const fileAvatarSchema = z
  .object({
    status: z.nativeEnum(AVATAR_STATUS),
    meshKey: nullableString,
    thumbnailKey: nullableString,
    polyCount: z.number().nullable(),
    processedAt: nullableIso,
    createdAt: iso,
  })
  .strict();

const fileGarmentSchema = z
  .object({
    id: z.string(),
    status: z.nativeEnum(GARMENT_STATUS),
    name: nullableString,
    category: z.nativeEnum(GARMENT_CATEGORY).nullable(),
    style: z.nativeEnum(GARMENT_STYLE).nullable(),
    season: z.array(z.nativeEnum(SEASON)),
    primaryColor: nullableString,
    secondaryColor: nullableString,
    colorPalette: z.array(z.string()),
    brand: nullableString,
    fabric: nullableString,
    tags: z.array(z.string()),
    originalImageKey: z.string(),
    processedImageKey: nullableString,
    thumbnailKey: nullableString,
    wearCount: z.number(),
    lastWornAt: nullableIso,
    isFavorite: z.boolean(),
    createdAt: iso,
    measurements: z
      .object({
        lengthCm: nullableNumber,
        widthCm: nullableNumber,
        sleeveLenCm: nullableNumber,
        sizeLabel: nullableString,
      })
      .strict()
      .nullable(),
    model3d: z
      .object({ meshKey: z.string(), textureKey: nullableString, thumbnailKey: nullableString })
      .strict()
      .nullable(),
  })
  .strict();

const fileOutfitSchema = z
  .object({
    id: z.string(),
    name: nullableString,
    source: z.nativeEnum(OUTFIT_SOURCE),
    occasion: z.nativeEnum(OCCASION).nullable(),
    matchScore: nullableNumber,
    isGenerated: z.boolean(),
    isSaved: z.boolean(),
    reasoning: nullableString,
    previewKey: nullableString,
    createdAt: iso,
    items: z.array(
      z
        .object({
          garmentId: nullableString,
          catalogItemId: nullableString,
          category: z.nativeEnum(GARMENT_CATEGORY),
        })
        .strict(),
    ),
  })
  .strict();

const fileCalendarEventSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    description: nullableString,
    startAt: iso,
    endAt: nullableIso,
    isAllDay: z.boolean(),
    location: nullableString,
    latitude: nullableNumber,
    longitude: nullableNumber,
    isIndoor: z.boolean().nullable(),
    occasion: z.nativeEnum(OCCASION).nullable(),
    dressCode: nullableString,
    timezone: nullableString,
    createdAt: iso,
  })
  .strict();

export const dataExportFileSchema = z
  .object({
    exportVersion: z.literal(DATA_EXPORT_VERSION),
    generatedAt: iso,
    /** Sections cut short because they hit the row cap (empty for any ordinary account). */
    truncated: z.array(z.string()),
    user: fileUserSchema,
    consents: z
      .object({
        bodyData: z.object({ granted: z.boolean(), grantedAt: nullableIso }).strict(),
      })
      .strict(),
    bodyMetrics: fileBodyMetricsSchema.nullable(),
    preferences: z.array(
      z.object({ key: z.string(), value: z.unknown(), updatedAt: iso }).strict(),
    ),
    avatar: fileAvatarSchema.nullable(),
    garments: z.array(fileGarmentSchema),
    outfits: z.array(fileOutfitSchema),
    outfitHistory: z.array(
      z
        .object({
          id: z.string(),
          outfitId: z.string(),
          wornAt: iso,
          rating: z.number().nullable(),
          notes: nullableString,
        })
        .strict(),
    ),
    outfitSchedules: z.array(
      z
        .object({
          id: z.string(),
          outfitId: z.string(),
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          calendarEventId: nullableString,
          notes: nullableString,
          createdAt: iso,
        })
        .strict(),
    ),
    calendarEvents: z.array(fileCalendarEventSchema),
    /** Connection status only: the Google tokens never leave the database. */
    calendarConnection: z
      .object({ provider: z.string(), connectedAt: iso, lastSyncedAt: nullableIso })
      .strict()
      .nullable(),
    /** When something happened, never from where: no IP address, no user agent. */
    authEvents: z.array(
      z
        .object({
          type: z.nativeEnum(AUTH_EVENT_TYPE),
          requestedAt: iso,
          consumedAt: nullableIso,
        })
        .strict(),
    ),
    /**
     * What an operator did to the account (suspend, lift, request erasure, export), with the reason
     * (#315). Never the operator who acted:
     * that is staff data.
     */
    operatorEvents: z.array(
      z
        .object({
          action: z.enum(['SUSPENDED', 'LIFTED', 'ERASURE_REQUESTED', 'EXPORTED']),
          reason: z.string(),
          createdAt: iso,
        })
        .strict(),
    ),
    /** What ran and how it ended; never the payload or result. */
    processingJobs: z.array(
      z
        .object({
          id: z.string(),
          type: z.string(),
          status: z.nativeEnum(JOB_STATUS),
          queuedAt: iso,
          completedAt: nullableIso,
          errorCode: nullableString,
        })
        .strict(),
    ),
  })
  .strict();
export type DataExportFile = z.infer<typeof dataExportFileSchema>;
