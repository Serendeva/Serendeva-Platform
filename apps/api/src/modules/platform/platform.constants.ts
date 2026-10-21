/** `ProcessingJob` rows are pruned this long after they were queued (DATA_LIFECYCLE.md §3). */
export const PROCESSING_JOB_RETENTION_DAYS = 30;
/** Refresh-token rows are pruned this long after they expired (DATA_LIFECYCLE.md §3). */
export const REFRESH_TOKEN_GRACE_DAYS = 7;
/** Rows deleted per statement, so a large backlog never holds one long lock. */
export const JOBS_PRUNE_BATCH_SIZE = 1_000;

/** Concurrency of the `platform` queue (CONTRACTS_AND_EVENTS.md §2.1). */
export const PLATFORM_QUEUE_CONCURRENCY = 4;

export const MS_PER_DAY = 86_400_000;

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
