// Absolute links to the public website for things that leave it: emails, the pass PDF and the
// Google Wallet pass. Only an https NEXT_PUBLIC_BASE_URL is used; anything else (local
// http://localhost) falls back to the live domain, so a link in a delivered email always works.

export const PUBLIC_SITE = "https://summersalsafestvarna.com";
const LANGS = ["en", "bg"];

export function publicSiteUrl() {
  const base = String(process.env.NEXT_PUBLIC_BASE_URL || "").trim();
  return /^https:\/\//.test(base) ? base.replace(/\/+$/, "") : PUBLIC_SITE;
}

export function legalUrls(lang = "en") {
  const site = publicSiteUrl();
  const locale = LANGS.includes(lang) ? lang : "en";
  return { terms: `${site}/${locale}/terms`, privacy: `${site}/${locale}/privacy` };
}
