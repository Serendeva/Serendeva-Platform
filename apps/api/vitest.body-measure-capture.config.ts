import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Explicit capture command is separate from normal tests because it writes a reviewed fixture.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/modules/user/__tests__/body-measure-fixture.capture.ts'],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
  },
  plugins: [swc.vite()],
});
