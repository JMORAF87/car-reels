import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  serverExternalPackages: [
    '@remotion/renderer',
    '@remotion/bundler',
    'puppeteer-core',
    '@remotion/compositor-darwin-arm64',
    '@remotion/compositor-darwin-x64',
  ],
  experimental: {
    serverActions: { bodySizeLimit: '50mb' },
  },
};

export default nextConfig;