import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
};

export default nextConfig;
