/** A PENDING export older than this is presumed lost and failed (a healthy one takes seconds). */
export const DATA_EXPORT_STALE_MS = 15 * 60_000;
/** Rolling window of the per-user export quota. */
export const DATA_EXPORT_QUOTA_WINDOW_MS = 24 * 60 * 60_000;
/** Rows read per query while assembling, so no single `findMany` is unbounded. */
export const DATA_EXPORT_PAGE_SIZE = 200;
/**
 * Most rows one section of the file holds. Far above what the product allows (500 garments, 500
 * outfits, one history row per outfit per day); it exists so a bug or abuse cannot build a file that
 * exhausts the API's memory. A section cut here is named in the file's `truncated` list.
 */
export const DATA_EXPORT_MAX_ROWS_PER_SECTION = 20_000;

/** Error codes stored on a FAILED export row. */
export const DATA_EXPORT_FAILURE = {
  TIMED_OUT: 'TIMED_OUT',
  ENQUEUE_FAILED: 'ENQUEUE_FAILED',
  EXPORT_FAILED: 'EXPORT_FAILED',
  ACCOUNT_INACTIVE: 'ACCOUNT_INACTIVE',
} as const;

/** R2 key of an export file (CONTRACTS_AND_EVENTS.md §6); one fixed key per export, so a retry overwrites. */
export const dataExportObjectKey = (userId: string, exportId: string): string =>
  `tmp/exports/${userId}/${exportId}.json`;
