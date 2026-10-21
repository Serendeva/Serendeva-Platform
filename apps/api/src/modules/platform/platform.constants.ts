/** `ProcessingJob` rows are pruned this long after they were queued (DATA_LIFECYCLE.md §3). */
export const PROCESSING_JOB_RETENTION_DAYS = 30;
/** Refresh-token rows are pruned this long after they expired or were revoked (DATA_LIFECYCLE.md §3). */
export const REFRESH_TOKEN_GRACE_DAYS = 7;
/** Rows deleted per statement, so a large backlog never holds one long lock. */
export const JOBS_PRUNE_BATCH_SIZE = 1_000;

/** Concurrency of the `platform` queue (CONTRACTS_AND_EVENTS.md §2.1). */
export const PLATFORM_QUEUE_CONCURRENCY = 4;

export const MS_PER_DAY = 86_400_000;
