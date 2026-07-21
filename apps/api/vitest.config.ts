import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC transforms TS decorators + emits metadata so NestJS DI works under Vitest.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
  },
  plugins: [swc.vite()],
});
