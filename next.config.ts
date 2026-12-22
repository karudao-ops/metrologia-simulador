import type { NextConfig } from 'next';

const isStaticExport = process.env.NEXT_OUTPUT === 'export';
const isSingleCpu = process.env.NEXT_BUILD_SINGLE_CPU === '1';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(isSingleCpu ? { experimental: { cpus: 1 } } : {}),
  ...(isStaticExport
    ? {
        output: 'export',
        images: {
          unoptimized: true,
        },
      }
    : {}),
  webpack: (config) => {
    if (isStaticExport) {
      config.cache = false;
    }
    return config;
  },
};

export default nextConfig;
