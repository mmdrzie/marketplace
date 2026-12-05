import type { NextConfig } from "next";

let bundleAnalyzer: (config: NextConfig) => NextConfig = (c) => c;

if (process.env.ANALYZE === 'true') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const withBundleAnalyzer = require('@next/bundle-analyzer');
  bundleAnalyzer = withBundleAnalyzer({ enabled: true });
}

const nextConfig: NextConfig = bundleAnalyzer({
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'localhost' },
      { protocol: 'http', hostname: 'localhost' },
      { protocol: 'https', hostname: '127.0.0.1' },
      { protocol: 'http', hostname: '127.0.0.1' },
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: '*.supabase.in' },
    ],
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 768, 1024, 1280, 1536],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },

  experimental: {
    optimizePackageImports: ['@tanstack/react-query', 'react-icons', 'framer-motion'],
    viewTransition: true,
  },
  allowedDevOrigins: (process.env.NEXT_PUBLIC_DEV_ORIGINS || 'localhost').split(',').map(s => s.trim()),

  async redirects() {
    return [
      {
        source: '/tuning/:path*',
        destination: '/catalog/tuning/:path*',
        permanent: true,
      },
      {
        source: '/catalog/tuning',
        destination: '/catalog/tuning/parts',
        permanent: true,
      },
      {
        source: '/catalog/tuning/',
        destination: '/catalog/tuning/parts',
        permanent: true,
      },
      {
        source: '/catalog/accessory',
        destination: '/catalog/accessory/parts',
        permanent: true,
      },
      {
        source: '/catalog/accessory/',
        destination: '/catalog/accessory/parts',
        permanent: true,
      },
      {
        source: '/encyclopedia/category/:id',
        destination: '/articles?section=knowledge&categoryId=:id',
        permanent: true,
      },
      {
        source: '/news',
        destination: '/articles?section=news',
        permanent: true,
      },
      {
        source: '/encyclopedia',
        destination: '/articles?section=knowledge',
        permanent: true,
      },
      {
        source: '/news/:slug',
        destination: '/articles/:slug',
        permanent: true,
      },
      {
        source: '/encyclopedia/:slug',
        destination: '/articles/:slug',
        permanent: true,
      },
      {
        source: '/price-estimator',
        destination: '/market-pulse?mode=sell',
        permanent: true,
      },
      {
        source: '/car-matchmaker',
        destination: '/market-pulse?mode=buy',
        permanent: true,
      },
      {
        source: '/imported/customs-calc',
        destination: '/market-pulse?mode=import',
        permanent: true,
      },
      {
        source: '/imported/charts',
        destination: '/market-pulse?mode=analyze',
        permanent: true,
      },
    ];
  },
});

export default nextConfig;
