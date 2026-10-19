/** Runs per user per UTC day (OPERATIONS_AND_RELIABILITY.md); failed and empty runs count. */
export const DAILY_RUN_QUOTA = 20;

/** A run still QUEUED/PROCESSING after this long is presumed lost and failed. */
export const STALE_RUN_MS = 10 * 60 * 1000;

/** Most garments described to the worker (most recently worn/created first). */
export const SNAPSHOT_GARMENT_CAP = 200;

/** How far back worn outfits are described, for non-repetition. */
export const RECENT_OUTFIT_DAYS = 14;

export const MAX_RESULTS = 5;

/** An outfit with fewer valid items than this is dropped when a result is stored. */
export const MIN_OUTFIT_ITEMS = 2;

/** `ProcessingJob.entityType` / `entityId` of a daily suggestions run. */
export const SUGGESTION_ENTITY_TYPE = 'suggestions';
export const DAILY_ENTITY_ID = 'DAILY';

/** 00:00 UTC of `now`'s day. There is no per-user timezone yet, so "today" is the UTC day. */
export function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
