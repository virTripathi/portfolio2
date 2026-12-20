import path from 'node:path';

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: path.resolve(import.meta.dirname, '../..'),
  reactStrictMode: true,
  poweredByHeader: false,
  ...(process.env.DOCKER_BUILD === '1' ? { output: 'standalone' } : {}),
  async headers() {
    const origin = new URL(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').origin;
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          {
            key: 'Content-Security-Policy-Report-Only',
            value: [
              "default-src 'self'",
              "base-uri 'self'",
              "frame-ancestors 'none'",
              "object-src 'none'",
              "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              `connect-src 'self' ${origin} https://vitals.vercel-insights.com`,
              "form-action 'self'",
            ].join('; '),
          },
        ],
      },
    ];
  },
  // Compile the shared workspace packages (they ship TypeScript source).
  transpilePackages: ['@portfolio/content', '@portfolio/types'],
  // three.js ships ESM; keep transpilation predictable.
  experimental: {
    optimizePackageImports: ['framer-motion'],
  },
};

export default function configure(phase) {
  if (phase === 'phase-production-build') {
    const value = process.env.NEXT_PUBLIC_API_URL;
    if (
      !value ||
      !/^https?:\/\//.test(value) ||
      new URL(value).origin !== value.replace(/\/$/, '')
    ) {
      throw new Error('Set NEXT_PUBLIC_API_URL to an explicit API origin before building.');
    }
  }
  return nextConfig;
}
