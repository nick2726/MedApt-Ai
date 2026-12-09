const { PHASE_DEVELOPMENT_SERVER } = require('next/constants');

/** @type {(phase: string) => import('next').NextConfig} */
const createNextConfig = (phase) => ({
  // Keep dev server artifacts separate from production `next build` output so
  // running a build never clobbers a live `next dev` session (.next/server chunks).
  distDir:
    process.env.NEXT_DIST_DIR ||
    (phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next'),
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
      },
      {
        protocol: 'http',
        hostname: '127.0.0.1',
      }
    ],
  },
  // Configure API URL for backend integration with Vercel-friendly environment variable
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
  },
  // Ensure output is configured properly for Vercel
  output: 'standalone',
  // Enable compression for better performance
  compress: true,
  // Increase performance by enabling SWC
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production' ? {
      exclude: ['error', 'warn'],
    } : false,
  },
  // Static generation optimization
  staticPageGenerationTimeout: 120,
  // Enable advanced page optimization
  poweredByHeader: false,
});

module.exports = createNextConfig;
