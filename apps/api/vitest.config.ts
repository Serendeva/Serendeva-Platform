import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC transforms TS decorators + emits metadata so NestJS DI works under Vitest.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    // The e2e files all share one Postgres and one Redis. Vitest defaults to one worker per core, and
    // 20 workers starved those two services into random 5 s test timeouts. A few workers keep the
    // suite fast and deterministic.
    poolOptions: { forks: { maxForks: 4, minForks: 1 } },
  },
  plugins: [swc.vite()],
});
