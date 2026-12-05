"use client";
import { useEffect, useRef } from "react";
import { UserPlus, LogIn, X, ChevronRight } from "lucide-react";
import { Link } from "@/routing";
import { useTranslations } from 'next-intl';

const optionClass = "group flex items-center gap-4 p-4 sm:p-5 rounded-2xl ring-1 ring-slate-200 bg-white text-left transition-[box-shadow,background-color] duration-200 hover:ring-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink";

export default function AuthModal({ isOpen, onClose }) {
  const t = useTranslations('AuthModal');
  const firstOptionRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  // Escape closes; focus starts on the first choice and returns where it was afterwards.
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement;
    firstOptionRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") onCloseRef.current(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 font-montserrat">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-[2px] animate-in fade-in duration-200" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="relative w-full max-w-md max-h-[90vh] overflow-y-auto custom-scrollbar rounded-3xl bg-white p-6 sm:p-8 shadow-[0_32px_80px_-24px_rgba(15,23,42,0.55)] animate-in fade-in zoom-in-95 duration-300"
      >
        <button
          onClick={onClose}
          aria-label={t('close')}
          className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
        >
          <X size={20} />
        </button>

        <div className="pr-8 mb-6">
          <h2 id="auth-modal-title" className="font-bebas text-4xl sm:text-5xl leading-none tracking-wide text-slate-900 uppercase">{t('title')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('subtitle')}</p>
        </div>

        <div className="flex flex-col gap-3">
          <Link ref={firstOptionRef} href="/login?mode=signup" onClick={onClose} className={optionClass}>
            <span className="w-11 h-11 shrink-0 rounded-xl bg-salsa-pink/10 text-salsa-pink-deep flex items-center justify-center transition-colors group-hover:bg-salsa-pink-deep group-hover:text-white">
              <UserPlus size={22} />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-black uppercase tracking-[0.08em] text-slate-900">{t('createAccount')}</span>
              <span className="block mt-1 text-[13px] leading-snug text-slate-600">{t('createAccountDesc')}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-900" />
          </Link>

          <Link href="/login" onClick={onClose} className={optionClass}>
            <span className="w-11 h-11 shrink-0 rounded-xl bg-salsa-mint/25 text-teal-700 flex items-center justify-center transition-colors group-hover:bg-teal-700 group-hover:text-white">
              <LogIn size={22} />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-black uppercase tracking-[0.08em] text-slate-900">{t('loginTitle')}</span>
              <span className="block mt-1 text-[13px] leading-snug text-slate-600">{t('loginDesc')}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-900" />
          </Link>
        </div>
      </div>
    </div>
  );
}
