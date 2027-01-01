import { z } from 'zod';
import { GARMENT_CATEGORY, GARMENT_STYLE, OCCASION, OUTFIT_SOURCE } from './enums';
import { TRY_ON_OUTPUT, TRY_ON_POSE } from './try-on';

/**
 * CROSS-REPO CONTRACT — the single source of truth shared with `serendeva-ai`
 * (compiled to JSON Schema in CI → generated into Pydantic there).
 *
 * Mirrors AGENTS/CONTRACTS_AND_EVENTS.md. NEVER change a payload shape without
 * bumping CONTRACT_VERSION (additive = minor, breaking = major) and updating that
 * doc in the same PR. See REPOSITORY_MANAGEMENT.md §6.
 */
export const CONTRACT_VERSION = '2.0.0' as const;

// ── Queues & job types (registry §2) ────────────────────────────────────────
export const QUEUE_NAMES = {
  GARMENT: 'garment',
  BODY: 'body',
  AVATAR: 'avatar',
  OUTFIT: 'outfit',
  CATALOG: 'catalog',
  PLATFORM: 'platform',
} as const;
export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const JOB_TYPES = {
  GARMENT_PROCESS: 'garment:process',
  GARMENT_GENERATE_3D: 'garment:generate-3d',
  BODY_MEASURE: 'body:measure',
  AVATAR_GENERATE: 'avatar:generate',
  AVATAR_RENDER_TRY_ON: 'avatar:render-try-on',
  OUTFIT_RECOMMEND: 'outfit:recommend',
  CATALOG_PROCESS: 'catalog:process',
  // platform queue (never leaves the API)
  USER_PURGE: 'user:purge',
  ASSETS_SWEEP_ORPHANS: 'assets:sweep-orphans',
  JOBS_PRUNE: 'jobs:prune',
  EMAIL_SEND: 'email:send',
  USER_EXPORT: 'user:export',
} as const;
export type JobType = (typeof JOB_TYPES)[keyof typeof JOB_TYPES];

/** Default BullMQ job options — set once in QueueService (registry §2.2). */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  // 24 h, not 1 h: a completion event the API missed is only repaired once the row is stale (60 min) and a
  // reconcile run (every 10 min) comes round; BullMQ must still hold the finished job then, or the real
  // result is lost and a job that succeeded is failed TIMED_OUT. `count` still bounds Redis memory.
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
} as const;

// ── WebSocket events (registry §5) ──────────────────────────────────────────
export const WS_EVENTS = {
  JOB_PROGRESS: 'job:progress',
  JOB_COMPLETED: 'job:completed',
  JOB_FAILED: 'job:failed',
  OUTFIT_SUGGESTED: 'outfit:suggested',
  NOTIFICATION: 'notification',
} as const;
export type WsEvent = (typeof WS_EVENTS)[keyof typeof WS_EVENTS];

// ── Worker error codes (registry §4.2) ──────────────────────────────────────
export const WORKER_ERROR_CODES = [
  'BG_REMOVAL_FAILED',
  'CLASSIFICATION_LOW_CONFIDENCE',
  'LANDMARKS_NOT_FOUND',
  'REFERENCE_OBJECT_NOT_FOUND',
  'MESH_GENERATION_FAILED',
  'INPUT_ASSET_MISSING',
  'CONTRACT_VERSION_MISMATCH',
] as const;
export type WorkerErrorCode = (typeof WORKER_ERROR_CODES)[number];

// ── Job payload envelope (registry §3.1) ────────────────────────────────────
export const jobEnvelopeSchema = z.object({
  contractVersion: z.string(),
  jobId: z.string(),
  traceId: z.string().min(1).regex(/\S/),
  userId: z.string().nullable(),
  enqueuedAt: z.string().datetime(),
  data: z.unknown(),
});
export type JobEnvelope<TData = unknown> = Omit<z.infer<typeof jobEnvelopeSchema>, 'data'> & {
  data: TData;
};

// ── Per-job DATA schemas (platform → worker) ────────────────────────────────
export const garmentProcessDataSchema = z.object({
  garmentId: z.string(),
  originalImageKey: z.string(),
  options: z.object({ generate3d: z.boolean().default(false) }).default({ generate3d: false }),
});
export type GarmentProcessData = z.infer<typeof garmentProcessDataSchema>;

export const bodyMeasureDataSchema = z.object({
  frontPhotoKey: z.string(),
  sidePhotoKey: z.string(),
  referenceObject: z.enum(['A4_PAPER', 'CREDIT_CARD', 'NONE']),
  declaredHeightCm: z.number().positive().nullable(),
});
export type BodyMeasureData = z.infer<typeof bodyMeasureDataSchema>;

export const garmentGenerate3dDataSchema = z.object({
  garmentId: z.string(),
  processedImageKey: z.string(),
  measurements: z.object({ lengthCm: z.number(), widthCm: z.number() }),
});
export type GarmentGenerate3dData = z.infer<typeof garmentGenerate3dDataSchema>;

export const avatarGenerateDataSchema = z.object({
  avatarId: z.string(),
  measurements: z.record(z.string(), z.number()),
  skinTone: z.string().nullable(),
  bodyPhotoKeys: z.array(z.string()).nullable(),
  /**
   * The height the person stated, in centimetres (contract 1.3.0). Required for the photo flow, where the
   * worker scales the body from it (decision 0001); in the measurements flow it repeats `measurements.heightCm`
   * when one is saved, else `null`.
   */
  declaredHeightCm: z.number().positive().nullable(),
});
export type AvatarGenerateData = z.infer<typeof avatarGenerateDataSchema>;

export const avatarRenderTryOnDataSchema = z.object({
  avatarId: z.string(),
  avatarMeshKey: z.string(),
  outfitId: z.string(),
  items: z
    .array(
      z.object({
        outfitItemId: z.string(),
        garmentId: z.string().nullable(),
        catalogItemId: z.string().nullable(),
        category: z.nativeEnum(GARMENT_CATEGORY),
        processedImageKey: z.string().nullable(),
        meshKey: z.string().nullable(),
        textureKey: z.string().nullable(),
      }),
    )
    .min(1),
  options: z
    .object({
      output: z.enum(TRY_ON_OUTPUT).default('BOTH'),
      pose: z.enum(TRY_ON_POSE).default('FRONT_STANDING'),
    })
    .default({ output: 'BOTH', pose: 'FRONT_STANDING' }),
});
export type AvatarRenderTryOnData = z.infer<typeof avatarRenderTryOnDataSchema>;

export const outfitRecommendDataSchema = z.object({
  requestType: z.enum(['DAILY', 'EVENT']),
  date: z.string(),
  occasion: z.nativeEnum(OCCASION).nullable(),
  calendarEventId: z.string().nullable(),
  weather: z
    .object({ tempC: z.number(), condition: z.string(), isDaytime: z.boolean() })
    .nullable(),
  constraints: z.object({
    includeVendorItems: z.boolean(),
    budget: z.number().nullable(),
    currency: z.string(),
    maxResults: z.number().int().positive(),
  }),
  // Trimmed projections — the worker never queries the DB (registry §3.6).
  user: z.record(z.string(), z.unknown()),
  garments: z.array(z.record(z.string(), z.unknown())),
  recentOutfits: z.array(z.record(z.string(), z.unknown())),
  catalogCandidates: z.array(z.record(z.string(), z.unknown())).default([]),
});
export type OutfitRecommendData = z.infer<typeof outfitRecommendDataSchema>;

/**
 * `catalog:process` (Stage 2): a vendor catalog photo → cut-out + classification, optionally a 3D asset.
 * Growth rule: new fields are added as optional/defaulted (minor bump) and readers ignore keys they
 * do not know — `options` is where new switches land, `vendorHints` is what the brand already knows.
 */
export const catalogProcessDataSchema = z.object({
  catalogItemId: z.string(),
  vendorId: z.string(),
  originalImageKey: z.string(),
  options: z.object({ generate3d: z.boolean().default(false) }).default({ generate3d: false }),
  // The brand's own labels. The worker may use them as evidence but never overrides them.
  vendorHints: z
    .object({
      category: z.nativeEnum(GARMENT_CATEGORY).optional(),
      style: z.nativeEnum(GARMENT_STYLE).optional(),
      primaryColor: z.string().optional(),
      tags: z.array(z.string()).optional(),
    })
    .default({}),
});
export type CatalogProcessData = z.infer<typeof catalogProcessDataSchema>;

// ── Per-job RESULT schemas (worker → platform) ──────────────────────────────
// Shared by `garment:process` and `catalog:process` so both workers emit one classification shape.
const classificationSchema = z.object({
  category: z.nativeEnum(GARMENT_CATEGORY),
  style: z.nativeEnum(GARMENT_STYLE).nullable(),
  primaryColor: z.string(),
  secondaryColor: z.string().nullable(),
  colorPalette: z.array(z.string()),
  fabric: z.string().nullable(),
  tags: z.array(z.string()),
  confidence: z.number().min(0).max(1),
});

const detectedMeasurementsSchema = z
  .object({
    lengthCm: z.number(),
    widthCm: z.number(),
    sleeveLenCm: z.number().nullable(),
    sizeLabel: z.string().nullable(),
  })
  .nullable();

export const garmentProcessResultSchema = z.object({
  processedImageKey: z.string(),
  thumbnailKey: z.string(),
  classification: classificationSchema,
  detectedMeasurements: detectedMeasurementsSchema,
});
export type GarmentProcessResult = z.infer<typeof garmentProcessResultSchema>;

export const garmentGenerate3dResultSchema = z.object({
  meshKey: z.string(),
  textureKey: z.string(),
  thumbnailKey: z.string(),
  polyCount: z.number().int().positive(),
  fileSizeBytes: z.number().int().positive(),
});
export type GarmentGenerate3dResult = z.infer<typeof garmentGenerate3dResultSchema>;

export const bodyMeasureResultSchema = z.object({
  measurements: z.object({
    heightCm: z.number(),
    chestCm: z.number(),
    waistCm: z.number(),
    hipsCm: z.number(),
    shoulderWidthCm: z.number(),
    armLengthCm: z.number(),
    inseamCm: z.number(),
    neckCircCm: z.number(),
  }),
  confidence: z.number().min(0).max(1),
  bodyType: z.string().nullable(),
  photosDeleted: z.boolean(),
});
export type BodyMeasureResult = z.infer<typeof bodyMeasureResultSchema>;

export const avatarGenerateResultSchema = z.object({
  meshKey: z.string(),
  thumbnailKey: z.string(),
  polyCount: z.number().int().positive(),
  fileSizeBytes: z.number().int().positive(),
  photosDeleted: z.boolean(),
});
export type AvatarGenerateResult = z.infer<typeof avatarGenerateResultSchema>;

export const avatarRenderTryOnResultSchema = z.object({
  avatarId: z.string(),
  outfitId: z.string(),
  previewKey: z.string(),
  sceneKey: z.string().nullable(),
  thumbnailKey: z.string().nullable(),
  modelVersion: z.string(),
  fileSizeBytes: z.number().int().positive(),
  durationMs: z.number().int().nonnegative(),
});
export type AvatarRenderTryOnResult = z.infer<typeof avatarRenderTryOnResultSchema>;

export const outfitRecommendResultSchema = z.object({
  outfits: z.array(
    z.object({
      matchScore: z.number(),
      occasion: z.nativeEnum(OCCASION).nullable(),
      source: z.nativeEnum(OUTFIT_SOURCE),
      items: z.array(
        z.object({
          garmentId: z.string().nullable(),
          catalogItemId: z.string().nullable(),
          category: z.nativeEnum(GARMENT_CATEGORY),
        }),
      ),
      reasoning: z.string(), // REQUIRED — SRS NFR-28 explainability
    }),
  ),
  modelVersion: z.string(),
});
export type OutfitRecommendResult = z.infer<typeof outfitRecommendResultSchema>;

export const catalogProcessResultSchema = z.object({
  processedImageKey: z.string(),
  thumbnailKey: z.string(),
  classification: classificationSchema,
  detectedMeasurements: detectedMeasurementsSchema,
  // Mirrors Catalog3DAsset; null unless `options.generate3d` was true and generation succeeded.
  asset3d: z
    .object({
      meshKey: z.string(),
      textureKey: z.string().nullable(),
      thumbnailKey: z.string().nullable(),
      polyCount: z.number().int().positive(),
      fileSizeBytes: z.number().int().positive(),
    })
    .nullable()
    .default(null),
  // Vendor-specific output that has no typed field yet. The platform stores nothing from it until a
  // later contract version types it.
  extra: z.record(z.string(), z.unknown()).default({}),
});
export type CatalogProcessResult = z.infer<typeof catalogProcessResultSchema>;

// ── Result envelope (registry §4.2) ─────────────────────────────────────────
export const resultEnvelopeSchema = z.object({
  contractVersion: z.string(),
  jobId: z.string(),
  type: z.string(),
  status: z.enum(['COMPLETED', 'FAILED']),
  entityId: z.string().nullable(),
  result: z.unknown().nullable(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      retryable: z.boolean(),
    })
    .nullable(),
  startedAt: z.string().datetime(),
  finishedAt: z.string().datetime(),
  workerVersion: z.string(),
});
export type ResultEnvelope = z.infer<typeof resultEnvelopeSchema>;

// ── WebSocket payloads (registry §5) ────────────────────────────────────────
export const wsJobCompletedSchema = z.object({
  jobId: z.string(),
  type: z.string(),
  entityId: z.string().nullable(),
  result: z.unknown(),
});
export type WsJobCompleted = z.infer<typeof wsJobCompletedSchema>;
