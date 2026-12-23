import path from 'node:path';
import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';
import { STATIC_SECURITY_HEADERS } from './src/lib/security-headers';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The framework name is not the visitor's business.
  poweredByHeader: false,
  // Self-contained server for the production image (docker/web.Dockerfile). The tracing root is the
  // monorepo root so workspace packages are traced into the bundle too.
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '../..'),
  // Workspace packages ship compiled dist; transpiling keeps HMR/types smooth.
  transpilePackages: [
    '@serendeva/types',
    '@serendeva/api-client',
    '@serendeva/utils',
    '@serendeva/ui',
  ],
  // Same on every response (BL-085). The per-response Content-Security-Policy is in src/middleware.ts.
  async headers() {
    return [{ source: '/:path*', headers: [...STATIC_SECURITY_HEADERS] }];
  },
};

// Sentry (BL-064). The SDK starts in src/instrumentation*.ts; this wrapper only shapes the build. Nothing
// is sent from the build itself: no telemetry, and no release or source-map upload (there is no auth
// token, so stack traces point at minified files). Tracing and debug code are stripped from the bundle.
export default withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  sourcemaps: { disable: true },
  release: { create: false, finalize: false },
  webpack: { treeshake: { removeTracing: true, removeDebugLogging: true } },
});
