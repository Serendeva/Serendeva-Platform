/** Runs per user per UTC day (OPERATIONS_AND_RELIABILITY.md); failed and empty runs count. */
export const DAILY_RUN_QUOTA = 20;

/** A run still QUEUED/PROCESSING after this long is presumed lost and failed. */
export const STALE_RUN_MS = 10 * 60 * 1000;

/** Most garments described to the worker (most recently worn/created first). */
export const SNAPSHOT_GARMENT_CAP = 200;

/**
 * Largest `data` of an `outfit:recommend` job, in bytes of JSON. The contract keeps payloads under 100 KB
 * (CONTRACTS_AND_EVENTS.md §3.1); 90 KB leaves room for the envelope around `data`. The garment cap above bounds
 * the count, this bounds the size: the worker writes `tags`, `colorPalette` and `fabric`, which the contract
 * does not limit.
 */
export const SNAPSHOT_MAX_BYTES = 90 * 1024;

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
