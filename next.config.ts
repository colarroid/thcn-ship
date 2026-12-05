import type { NextConfig } from 'next';

/* Every admin page shows private, constantly changing data, so pages render on each request
   (cacheComponents off) and nothing private can be cached by accident. */
const nextConfig: NextConfig = {
  cacheComponents: false,
  serverExternalPackages: ['cloudinary', 'exceljs'],

  async rewrites() {
    return {
      beforeFiles: [
        /* The public pages are static files built from site/ (scripts/build-site.mjs). */
        { source: '/', destination: '/site/index.html' },
        { source: '/apply', destination: '/site/apply.html' },
        { source: '/favicon.ico', destination: '/assets/favicon.png' },
      ],
      afterFiles: [],
      fallback: [],
    };
  },

  async redirects() {
    return [
      /* The old Vercel address sends everyone to the same page on the church's domain. */
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'thcn-ship.vercel.app' }],
        destination: 'https://scholarship.thehopenation.church/:path*',
        permanent: true,
      },
      { source: '/index.html', destination: '/', permanent: true },
      { source: '/apply.html', destination: '/apply', permanent: true },
      { source: '/admin', destination: '/administrator', permanent: false },
    ];
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      {
        source: '/administrator/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
      {
        source: '/administrator',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
    ];
  },
};

export default nextConfig;
