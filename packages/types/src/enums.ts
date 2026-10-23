/**
 * Shared enums as `const` objects (never TS `enum`, per CODE_STANDARDS §TypeScript).
 * These mirror the Prisma enums in `@serendeva/database` for use in cross-platform
 * code (web/mobile) that must not import the Prisma client.
 */

export const ROLES = {
  CONSUMER: 'CONSUMER',
  VENDOR_MEMBER: 'VENDOR_MEMBER',
  VENDOR_ADMIN: 'VENDOR_ADMIN',
  ADMIN: 'ADMIN',
  SUPER_ADMIN: 'SUPER_ADMIN',
} as const;
export type Role = (typeof ROLES)[keyof typeof ROLES];

export const GARMENT_STATUS = {
  UPLOADING: 'UPLOADING',
  PROCESSING: 'PROCESSING',
  READY: 'READY',
  FAILED: 'FAILED',
} as const;
export type GarmentStatus = (typeof GARMENT_STATUS)[keyof typeof GARMENT_STATUS];

export const AVATAR_STATUS = {
  PENDING: 'PENDING',
  GENERATING: 'GENERATING',
  READY: 'READY',
  FAILED: 'FAILED',
} as const;
export type AvatarStatus = (typeof AVATAR_STATUS)[keyof typeof AVATAR_STATUS];

export const BODY_METRICS_SOURCE = {
  MANUAL: 'manual',
  PHOTO: 'photo',
  SCAN: 'scan',
} as const;
export type BodyMetricsSource = (typeof BODY_METRICS_SOURCE)[keyof typeof BODY_METRICS_SOURCE];

export const GARMENT_CATEGORY = {
  TOP: 'TOP',
  BOTTOM: 'BOTTOM',
  DRESS: 'DRESS',
  OUTERWEAR: 'OUTERWEAR',
  FOOTWEAR: 'FOOTWEAR',
  ACCESSORY: 'ACCESSORY',
  INNERWEAR: 'INNERWEAR',
  ACTIVEWEAR: 'ACTIVEWEAR',
} as const;
export type GarmentCategory = (typeof GARMENT_CATEGORY)[keyof typeof GARMENT_CATEGORY];

export const GARMENT_STYLE = {
  CASUAL: 'CASUAL',
  FORMAL: 'FORMAL',
  SMART_CASUAL: 'SMART_CASUAL',
  SPORTY: 'SPORTY',
  TRADITIONAL: 'TRADITIONAL',
  STREETWEAR: 'STREETWEAR',
  BOHEMIAN: 'BOHEMIAN',
  VINTAGE: 'VINTAGE',
} as const;
export type GarmentStyle = (typeof GARMENT_STYLE)[keyof typeof GARMENT_STYLE];

export const SEASON = {
  SPRING: 'SPRING',
  SUMMER: 'SUMMER',
  AUTUMN: 'AUTUMN',
  WINTER: 'WINTER',
  ALL_SEASON: 'ALL_SEASON',
} as const;
export type Season = (typeof SEASON)[keyof typeof SEASON];

export const OCCASION = {
  DAILY: 'DAILY',
  WORK: 'WORK',
  FORMAL_EVENT: 'FORMAL_EVENT',
  CASUAL_OUTING: 'CASUAL_OUTING',
  PARTY: 'PARTY',
  WEDDING: 'WEDDING',
  INTERVIEW: 'INTERVIEW',
  DATE: 'DATE',
  SPORTS: 'SPORTS',
  TRAVEL: 'TRAVEL',
} as const;
export type Occasion = (typeof OCCASION)[keyof typeof OCCASION];

export const OUTFIT_SOURCE = {
  WARDROBE: 'WARDROBE',
  VENDOR: 'VENDOR',
  MIXED: 'MIXED',
} as const;
export type OutfitSource = (typeof OUTFIT_SOURCE)[keyof typeof OUTFIT_SOURCE];

export const JOB_STATUS = {
  QUEUED: 'QUEUED',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const;
export type JobStatus = (typeof JOB_STATUS)[keyof typeof JOB_STATUS];

export const CATALOG_EVENT_TYPE = {
  IMPRESSION: 'IMPRESSION',
  CLICK: 'CLICK',
} as const;
export type CatalogEventType = (typeof CATALOG_EVENT_TYPE)[keyof typeof CATALOG_EVENT_TYPE];

export const AUTH_EVENT_TYPE = {
  EMAIL_VERIFICATION: 'EMAIL_VERIFICATION',
  PASSWORD_RESET: 'PASSWORD_RESET',
  PASSWORD_CHANGE: 'PASSWORD_CHANGE',
} as const;
export type AuthEventType = (typeof AUTH_EVENT_TYPE)[keyof typeof AUTH_EVENT_TYPE];
