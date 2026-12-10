"use client";
import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { Link } from "@/routing";
import { useTranslations } from 'next-intl';

const choiceBtn = "flex-1 min-h-11 px-3 py-2 rounded-xl text-xs leading-tight font-black uppercase tracking-[0.06em] transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900";

export default function CookieBanner() {
  const t = useTranslations('CookieBanner');
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // Ask only once; wait a moment so it doesn't pop up the instant the page loads.
    if (!localStorage.getItem("ssf_cookie_consent")) {
      const timer = setTimeout(() => setIsVisible(true), 1500);
      return () => clearTimeout(timer);
    }
  }, []);

  // The footer "Cookie settings" link reopens the banner.
  useEffect(() => {
    const open = () => setIsVisible(true);
    window.addEventListener("openCookieSettings", open);
    return () => window.removeEventListener("openCookieSettings", open);
  }, []);

  const handleAcceptAll = () => {
    localStorage.setItem("ssf_cookie_consent", "all");
    // Wakes up the Analytics component.
    window.dispatchEvent(new Event("cookieConsentChanged"));
    setIsVisible(false);
  };

  const handleAcceptEssential = () => {
    // Only what the site needs to work (like login sessions).
    const withdrew = localStorage.getItem("ssf_cookie_consent") === "all";
    localStorage.setItem("ssf_cookie_consent", "essential");
    setIsVisible(false);
    if (withdrew) {
      // Analytics was already running: remove its cookies and reload so it stops.
      document.cookie.split(";").map(c => c.split("=")[0].trim()).filter(name => name === "_ga" || name.startsWith("_ga_")).forEach(name => {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
      });
      window.location.reload();
    }
  };

  if (!isVisible) return null;

  return (
    <section
      aria-label={t('title')}
      className="fixed z-[999] inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:inset-x-auto sm:left-6 sm:bottom-6 sm:w-[400px] font-montserrat animate-in fade-in slide-in-from-bottom-4 duration-500"
    >
      <div className="relative rounded-2xl bg-slate-900 p-5 sm:p-6 ring-1 ring-white/10 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.6)]">
        <button
          onClick={handleAcceptEssential}
          aria-label={t('ariaClose')}
          className="absolute top-3 right-3 w-9 h-9 flex items-center justify-center rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
        >
          <X size={18} />
        </button>

        <h2 className="pr-10 font-bebas text-2xl leading-none tracking-wide text-white">{t('title')}</h2>
        <p className="mt-2.5 text-[13px] leading-relaxed text-slate-300">
          {t('desc1')}
          <Link href="/privacy" className="font-semibold text-salsa-pink underline-offset-2 hover:underline">{t('privacyLink')}</Link>
          {t('desc2')}
        </p>

        <div className="mt-4 flex gap-2.5">
          <button onClick={handleAcceptEssential} className={`${choiceBtn} bg-white/10 text-white hover:bg-white/15`}>
            {t('btnEssential')}
          </button>
          <button onClick={handleAcceptAll} className={`${choiceBtn} bg-salsa-pink-deep text-white hover:bg-salsa-pink-deeper`}>
            {t('btnAcceptAll')}
          </button>
        </div>
      </div>
    </section>
  );
}
