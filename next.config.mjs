import createNextIntlPlugin from 'next-intl/plugin';
import { securityHeaders } from './lib/security-headers.mjs';

const withNextIntl = createNextIntlPlugin('./i18n.js');

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  // 🚀 PERFORMANCE FIX: Allow external image optimization
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'www.doitinparis.com' },
    ],
  },
  // Security headers, including the Content-Security-Policy: see lib/security-headers.mjs.
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders({
          authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
          dev: process.env.NODE_ENV !== 'production',
        }),
      },
    ]
  },
};

export default withNextIntl(nextConfig);