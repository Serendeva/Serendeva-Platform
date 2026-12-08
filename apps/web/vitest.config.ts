import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Next's tsconfig keeps JSX as `preserve` for its own compiler; Vitest needs the automatic runtime
  // so component tests can render without importing React.
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    include: ['src/**/*.spec.{ts,tsx}'],
    // Unit tests only: the route tests (`routes.e2e.mjs`) and Playwright run a real server and are not measured.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.spec.{ts,tsx}', 'src/**/*.d.ts'],
      reporter: ['text-summary', 'html'],
      reportsDirectory: './coverage',
    },
  },
});
