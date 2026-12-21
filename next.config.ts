import type { NextConfig } from 'next';

const isStaticExport = process.env.NEXT_OUTPUT === 'export';

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
