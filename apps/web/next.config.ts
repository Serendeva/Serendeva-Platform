import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship compiled dist; transpiling keeps HMR/types smooth.
  transpilePackages: [
    '@serendeva/types',
    '@serendeva/api-client',
    '@serendeva/utils',
    '@serendeva/ui',
  ],
};

export default nextConfig;
