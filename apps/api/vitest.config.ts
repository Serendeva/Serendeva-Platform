import { availableParallelism } from 'node:os';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// The e2e files all share one Postgres and one Redis. Vitest defaults to one worker per core (minus
// one), and ~20 workers on a many-core machine starved those two services into random 5 s test
// timeouts. So: never more than 4 workers, and never more than Vitest's own default, because a small
// CI runner that already ran one worker only got slower (and starved the mobile tests that run beside
// it) when the cap was a flat 4.
const MAX_WORKERS = Math.max(1, Math.min(4, availableParallelism() - 1));

// SWC transforms TS decorators + emits metadata so NestJS DI works under Vitest.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    // Rate-limit counters stay per process in tests: parallel files and repeated runs must not share
    // counters through the real Redis. `test/redis-throttler.e2e-spec.ts` opts in to Redis explicitly.
    env: { THROTTLE_STORAGE: 'memory' },
    poolOptions: { forks: { maxForks: MAX_WORKERS, minForks: 1 } },
  },
  plugins: [swc.vite()],
});
