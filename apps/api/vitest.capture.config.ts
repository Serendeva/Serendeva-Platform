import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Explicit capture commands are kept out of the normal unit/e2e test suite because they write
// reviewed shared fixtures to packages/types/fixtures/jobs.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/modules/wardrobe/__tests__/garment-process-fixture.capture.ts'],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
  },
  plugins: [swc.vite()],
});
