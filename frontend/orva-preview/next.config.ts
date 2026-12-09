import type { NextConfig } from 'next';
import media from './config/public-media-files.json';

const cloudinary = `https://res.cloudinary.com/${media.cloudName}`;

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  devIndicators: false,
  images: {
    remotePatterns: [
      ...Object.values(media.deliveryPaths)
        .filter((path) => path.startsWith('image/'))
        .map((path) => new URL(`${cloudinary}/${path}`)),
      new URL(`${cloudinary}/image/upload/${media.folder}/**`),
    ],
  },
  experimental: {
    // Route changes can leave stale loader trees in the persistent dev cache.
    turbopackFileSystemCacheForDev: false,
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};
export default config;
