import createNextIntlPlugin from 'next-intl/plugin';
import { securityHeaders } from './lib/security-headers.mjs';

const withNextIntl = createNextIntlPlugin('./i18n.js');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 🚀 PERFORMANCE FIX: Allow external image optimization
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'www.doitinparis.com' },
    ],
  },
  // The pass PDF (lib/ticket-pdf.js) reads its fonts and header photo from disk at run time;
  // ship them with the routes that build it.
  // Load the PDF and QR libraries from node_modules at run time, exactly as the tests do,
  // instead of bundling them.
  serverExternalPackages: ['jspdf', 'qrcode'],
  outputFileTracingIncludes: {
    '/api/send-ticket': ['./assets/ticket-pdf/**', './app/fonts/BebasNeueCyrillic.ttf'],
    '/api/tickets/pdf': ['./assets/ticket-pdf/**', './app/fonts/BebasNeueCyrillic.ttf'],
  },
  // The promoter dashboard used to live at /guest-dancer; keep old bookmarks and links working.
  async redirects() {
    return [
      { source: '/:locale(en|bg)/guest-dancer', destination: '/:locale/promoter', permanent: true },
      { source: '/guest-dancer', destination: '/promoter', permanent: true },
    ];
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