import { Modak, Montserrat } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { PopupProvider } from '@/components/PopupProvider';
import CookieBanner from "@/components/CookieBanner";
import Analytics from "@/components/Analytics";
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { routing } from '@/i18n-config';

// Bebas with Cyrillic glyphs, bundled locally.
const bebas = localFont({
  src: '../fonts/BebasNeueCyrillic.ttf',
  variable: '--font-bebas',
  display: 'swap',
});

const montserrat = Montserrat({
  subsets: ["latin", "cyrillic"],
  variable: '--font-montserrat',
  display: 'swap',
});

const modak = Modak({
  weight: '400',
  subsets: ["latin"],
  variable: '--font-modak',
  display: 'swap',
});

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  const siteName = t("siteName");
  return {
    title: { default: siteName, template: `%s | ${siteName}` },
    description: t("description"),
    openGraph: { siteName, title: siteName, description: t("description"), locale, type: "website" },
  };
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children, params }) {
  const { locale } = await params;

  if (!routing.locales.includes(locale)) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html lang={locale} className="scroll-smooth">
      <body className={`${modak.variable} ${bebas.variable} ${montserrat.variable} antialiased`}>
        <NextIntlClientProvider messages={messages}>
          <PopupProvider>
            {children}
          </PopupProvider>
          <CookieBanner />
          <Suspense fallback={null}><Analytics /></Suspense>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}