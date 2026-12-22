import path from 'node:path';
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

export default nextConfig;
