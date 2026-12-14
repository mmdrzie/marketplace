import type { NextConfig } from "next";

let bundleAnalyzer: (config: NextConfig) => NextConfig = (c) => c;

if (process.env.ANALYZE === 'true') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const withBundleAnalyzer = require('@next/bundle-analyzer');
  bundleAnalyzer = withBundleAnalyzer({ enabled: true });
}

const extraImageHosts = [
  ...(process.env.NEXT_PUBLIC_IMAGE_HOSTS || '').split(','),
  process.env.S3_PUBLIC_URL || '',
]
  .map((value) => value.trim())
  .filter(Boolean)
  .map((value) => {
    try {
      return new URL(value).hostname;
    } catch {
      return value;
    }
  });

const nextConfig: NextConfig = bundleAnalyzer({
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'localhost' },
      { protocol: 'http', hostname: 'localhost' },
      { protocol: 'https', hostname: '127.0.0.1' },
      { protocol: 'http', hostname: '127.0.0.1' },
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: '*.supabase.in' },
      { protocol: 'https', hostname: '*.amazonaws.com' },
      { protocol: 'https', hostname: '*.r2.cloudflarestorage.com' },
      ...extraImageHosts.map((hostname) => ({ protocol: 'https' as const, hostname })),
    ],
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 768, 1024, 1280, 1536],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },

  experimental: {
    optimizePackageImports: ['@tanstack/react-query', 'react-icons', 'framer-motion'],
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
        ],
      },
    ];
  },
  allowedDevOrigins: (process.env.NEXT_PUBLIC_DEV_ORIGINS || 'localhost').split(',').map(s => s.trim()),

  /**
   * Dev-only same-origin API proxy for mobile/HTTPS testing:
   *   API_PROXY_TARGET=http://localhost:4000
   *   NEXT_PUBLIC_API_URL=
   * A phone opens one HTTPS tunnel to Next; /api is forwarded to the backend,
   * so cookies stay same-origin and CORS is not involved.
   */
  async rewrites() {
    const target = (process.env.API_PROXY_TARGET || '').trim().replace(/\/+$/, '');
    if (!target) return [];
    return [{ source: '/api/:path*', destination: `${target}/api/:path*` }];
  },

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
