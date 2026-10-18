/** Rough wait shown to clients for a queued try-on render (API_DESIGN.md `POST /avatar/try-on`). */
export const TRY_ON_ESTIMATED_SECONDS = 30;

/** Max in-flight try-on renders per user across outfits; beyond it `JOB_QUEUE_LIMIT` (429). */
export const TRY_ON_MAX_ACTIVE_PER_USER = 3;

/**
 * A try-on job that has been *running* (since BullMQ's `active` event) this long is presumed lost
 * (worker died, ack never arrived) and is failed so it cannot block its outfit or hold quota.
 * Late results are then ignored.
 */
export const TRY_ON_STALE_PROCESSING_MS = 15 * 60_000;

/**
 * A job that never started within this long (or whose start was never observed) is also presumed
 * lost. Deliberately much longer than a healthy backlog: waiting in the queue is not a failure.
 */
export const TRY_ON_STALE_QUEUED_MS = 60 * 60_000;

/** Attempts at the quota-check + job-insert transaction when Postgres reports a serialization conflict. */
export const TRY_ON_CLAIM_ATTEMPTS = 5;

/** Upper bound of the random pause before retry N is `N * this`, de-synchronising colliding requests. */
export const TRY_ON_CLAIM_BACKOFF_MS = 25;
