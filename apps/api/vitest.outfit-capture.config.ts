import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Explicit capture command is separate from normal tests because it writes a reviewed fixture.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/modules/outfit/recommendation/__tests__/outfit-recommend-fixture.capture.ts'],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
  },
  plugins: [swc.vite()],
});
