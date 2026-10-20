import { registerAs } from '@nestjs/config';

/**
 * Where rate-limit counters live. `redis` (default) shares them between API instances; `memory` keeps
 * them per process and is meant for the test runner, whose parallel files and repeated runs must not
 * share counters through a real Redis.
 */
export const throttleConfig = registerAs('throttle', () => ({
  storage: process.env.THROTTLE_STORAGE === 'memory' ? ('memory' as const) : ('redis' as const),
}));
