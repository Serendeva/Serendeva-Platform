import { registerAs } from '@nestjs/config';

/**
 * Whether this API process also runs the `platform` queue worker (retention jobs, account purges).
 * On by default; switch it off for API-only instances and in the test runner. Anything other than the
 * literal `false` leaves it on, so a typo never silently stops the retention jobs.
 */
export const platformConfig = registerAs('platform', () => ({
  workerEnabled: process.env.PLATFORM_WORKER_ENABLED !== 'false',
  // Key for the HMAC that turns an erased account's email into its tombstone. Empty = purge refuses to run.
  tombstoneSecret: process.env.TOMBSTONE_HMAC_SECRET ?? '',
}));
