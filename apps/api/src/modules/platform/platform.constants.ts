import type { JobType, QueueName } from '@serendeva/types';

/** `ProcessingJob` rows are pruned this long after they were queued (DATA_LIFECYCLE.md §3). */
export const PROCESSING_JOB_RETENTION_DAYS = 30;
/** Refresh-token rows are pruned this long after they expired (DATA_LIFECYCLE.md §3). */
export const REFRESH_TOKEN_GRACE_DAYS = 7;
/** A `DataExport` record is pruned this long after it was requested; its file is gone after 7 days (DATA_LIFECYCLE.md §3). */
export const DATA_EXPORT_RECORD_RETENTION_DAYS = 30;
/** Rows deleted per statement, so a large backlog never holds one long lock. */
export const JOBS_PRUNE_BATCH_SIZE = 1_000;

/** Concurrency of the `platform` queue (CONTRACTS_AND_EVENTS.md §2.1). */
export const PLATFORM_QUEUE_CONCURRENCY = 4;

export const MS_PER_DAY = 86_400_000;
export const MS_PER_MINUTE = 60_000;

/**
 * How often jobs the database still shows open are checked against BullMQ (`assets:sweep-orphans` with
 * `{ only: 'stale-jobs' }`). A completion event the API missed (a deploy, a crash, a Redis blip) is repaired
 * on the first run after the row becomes a candidate, instead of at the nightly sweep.
 */
export const JOBS_RECONCILE_EVERY_MINUTES = 10;

/** Accounts handled per query by `user:purge`, so one run never loads the whole backlog. */
export const PURGE_BATCH_SIZE = 50;
/** A claim older than this is treated as abandoned (the run that made it crashed) and can be taken over. */
export const PURGE_CLAIM_STALE_MS = 60 * 60_000;

/** R2 folders that hold an account's data (CONTRACTS_AND_EVENTS.md §6); all are deleted by prefix. */
export const userPurgePrefixes = (userId: string): string[] => [
  `users/${userId}/`,
  `tmp/body-photos/${userId}/`,
  `tmp/exports/${userId}/`,
];

/**
 * Folders of an account in the AI worker's bucket (docs/decisions/worker-bucket.md): its body photos in
 * flight and any result waiting to be promoted. Deleted as well as `userPurgePrefixes`; with one bucket
 * both lists point at the same place and deleting twice is harmless.
 */
export const workerPurgePrefixes = (userId: string): string[] => [
  `users/${userId}/`,
  `tmp/body-photos/${userId}/`,
];

/**
 * Redis keys that belong to one account (CONTRACTS_AND_EVENTS.md §7) and can outlive it. The other
 * per-user namespaces (`idem:`, `cache:wardrobe:`, `cache:suggestions:`) expire within 24 hours and an
 * account that has been inactive for 30 days cannot create new ones, so nothing is left to scan for.
 */
export const PURGE_REDIS_KEYS: ReadonlyArray<(userId: string) => string> = [
  (userId) => `rl:login-fail:${userId}`,
  (userId) => `auth:verify:${userId}`,
  (userId) => `auth:pwreset:${userId}`,
];

/** Shortest tombstone secret accepted: a placeholder such as `change-me` must never be a key. */
export const PURGE_MIN_SECRET_LENGTH = 32;

/** Jobs handled per query by `assets:sweep-orphans`. */
export const SWEEP_BATCH_SIZE = 100;
/**
 * A job is presumed lost, not just slow, after this long (OPERATIONS_AND_RELIABILITY.md §4.1; the
 * per-type alert thresholds in §1 are minutes-scale targets, far below "never coming back"). Same
 * values the try-on request path already uses when it reaps a user's own overdue jobs.
 */
export const STALE_PROCESSING_MS = 15 * 60_000;
export const STALE_QUEUED_MS = 60 * 60_000;
/** A garment still UPLOADING after this long lost its request (DATA_LIFECYCLE.md §5). */
export const STUCK_UPLOAD_MAX_AGE_MS = MS_PER_DAY;
/** Body photos are transient: the worker deletes them in minutes, the R2 lifecycle rule within 24 h. */
export const BODY_PHOTO_MAX_AGE_MS = MS_PER_DAY;
/** A result the API did not promote within a day (failed job, crash) is deleted from the worker's bucket. */
export const STAGED_RESULT_MAX_AGE_MS = MS_PER_DAY;

/**
 * An R2 object under `users/` is only judged after this long: the row is written before the upload and
 * the worker's result lands within minutes, so a day is far past any in-flight window (DATA_LIFECYCLE.md §5).
 */
export const ORPHAN_OBJECT_MIN_AGE_MS = MS_PER_DAY;
/** Most orphaned objects one run deletes; the rest wait for the next night. Bounds the damage of a bug. */
export const ORPHAN_MAX_DELETES_PER_RUN = 5_000;
/**
 * Circuit breaker: when at least this many old objects were judged and more than this share of them have
 * no owner, the sweep deletes nothing and fails. Routine leftovers are a handful of files; a majority means
 * the API is pointed at the wrong database or a code path is leaking, and a human should look first.
 */
export const ORPHAN_BREAKER_MIN_SAMPLE = 20;
export const ORPHAN_BREAKER_MAX_RATIO = 0.5;
/** Orphans re-verified and deleted per round, so the re-check queries stay small. */
export const ORPHAN_DELETE_CHUNK = 500;

/** The BullMQ queue each job type travels on (CONTRACTS_AND_EVENTS.md §2.1). */
export const QUEUE_BY_JOB_TYPE: Readonly<Partial<Record<JobType, QueueName>>> = {
  'garment:process': 'garment',
  'garment:generate-3d': 'garment',
  'body:measure': 'body',
  'avatar:generate': 'avatar',
  'avatar:render-try-on': 'avatar',
  'outfit:recommend': 'outfit',
  'catalog:process': 'catalog',
};
