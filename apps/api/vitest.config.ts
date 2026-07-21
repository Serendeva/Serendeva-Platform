import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC transforms TS decorators + emits metadata so NestJS DI works under Vitest.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    // Test files run sequentially, not in parallel workers. CPU-heavy Argon2id
    // hashing (PasswordService/AuthService specs) running concurrently with
    // e2e specs that open real Postgres connections can starve the event loop
    // enough on constrained CI runners to corrupt the pg SASL handshake
    // timing ("SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a
    // string") -- intermittent, not reproducible on a less contended machine.
    fileParallelism: false,
  },
  plugins: [swc.vite()],
});
