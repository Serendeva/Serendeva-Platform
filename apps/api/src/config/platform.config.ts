import { registerAs } from '@nestjs/config';

/**
 * Whether this API process also runs the `platform` queue worker (retention jobs, account purges).
 * On by default; switch it off for API-only instances and in the test runner. Anything other than the
 * literal `false` leaves it on, so a typo never silently stops the retention jobs.
 */
export type OrphanSweepMode = 'off' | 'dry-run' | 'delete';

/**
 * What the nightly R2 orphan sweep may do (`assets:sweep-orphans`, DATA_LIFECYCLE.md §5). Deleting a
 * user's file cannot be undone, so only the exact word `delete` deletes: unset or any other value is
 * `dry-run` (walk, judge, count, log, delete nothing) and `off` skips the walk. Set `off` before
 * restoring a database backup: rows made after the backup are gone while their files are not, and
 * the sweep would take those files for orphans (OPERATIONS_AND_RELIABILITY.md §10).
 */
export function parseOrphanSweepMode(value: string | undefined): OrphanSweepMode {
  return value === 'delete' || value === 'off' ? value : 'dry-run';
}

export const platformConfig = registerAs('platform', () => ({
  workerEnabled: process.env.PLATFORM_WORKER_ENABLED !== 'false',
  // Key for the HMAC that turns an erased account's email into its tombstone. Empty = purge refuses to run.
  tombstoneSecret: process.env.TOMBSTONE_HMAC_SECRET ?? '',
  orphanSweepMode: parseOrphanSweepMode(process.env.ORPHAN_SWEEP_MODE),
}));
