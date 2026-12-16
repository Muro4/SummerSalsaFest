"use client";
import { Check, Clock, Download, Loader2 } from "lucide-react";
import { useTranslations } from 'next-intl';
import Button from "@/components/Button";
import PassTicket from "@/components/PassTicket";
import { legalLinks } from "@/components/legal/legalLinks";

// After Stripe: confirming, still preparing (no passes yet), or the paid passes with PDF downloads.
export default function SuccessView({ loading, tickets, downloadingId, onDownload }) {
  const t = useTranslations('Success');

  if (loading && !tickets.length) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 pt-28 pb-16 text-center" role="status">
        <Loader2 className="animate-spin text-salsa-pink" size={44} />
        <p className="mt-6 font-bebas text-3xl md:text-4xl leading-none tracking-wide text-slate-900 uppercase">{t('confirming')}</p>
        <p className="mt-2 text-sm text-slate-600">{t('doNotClose')}</p>
      </div>
    );
  }

  if (!tickets.length) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4 pt-32 pb-20">
        <section className="w-full max-w-xl rounded-3xl bg-white p-8 md:p-12 text-center ring-1 ring-slate-900/5 shadow-[0_30px_70px_-35px_rgba(15,23,42,0.35)] animate-in fade-in zoom-in-95 duration-500">
          <span className="mx-auto mb-6 flex w-16 h-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <Clock size={30} />
          </span>
          <h1 className="font-bebas text-5xl leading-none tracking-wide text-slate-900 uppercase text-balance">{t('pendingTitle')}</h1>
          <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-slate-600 text-pretty">{t('pendingDesc')}</p>
          <Button href="/account" variant="primary" size="lg" className="mt-8">{t('btnAccount')}</Button>
        </section>
      </div>
    );
  }

  return (
    <div className="px-4 md:px-6 pt-32 md:pt-40 pb-20 md:pb-28">
      <header className="mx-auto max-w-2xl text-center animate-in fade-in slide-in-from-bottom-4 duration-500">
        <span className="mx-auto mb-6 flex w-16 h-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/60">
          <Check size={32} strokeWidth={3} />
        </span>
        <h1 className="font-bebas text-5xl sm:text-6xl md:text-7xl leading-[0.95] tracking-wide text-slate-900 uppercase text-balance">{t('successTitle')}</h1>
        <p className="mt-4 text-base md:text-lg leading-relaxed text-slate-600">{t('savedMsg')}</p>
      </header>

      <ul className="mt-12 md:mt-16 flex flex-col gap-12">
        {tickets.map(ticket => (
          <li key={ticket.id} className="flex flex-col items-center gap-5 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <PassTicket ticket={ticket} />
            <Button
              onClick={() => onDownload(ticket)}
              isLoading={downloadingId === ticket.id}
              disabled={downloadingId === ticket.id || ticket.status !== 'active'}
              variant="secondary"
              size="md"
              icon={Download}
            >
              {t('btnDownload')}
            </Button>
          </li>
        ))}
      </ul>

      <div className="mt-14 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
        <Button href="/account" variant="primary" size="lg" className="w-full max-w-xs sm:w-auto">{t('btnAccount')}</Button>
        <Button href="/" variant="outline" size="lg" className="w-full max-w-xs sm:w-auto bg-white">{t('btnHome')}</Button>
      </div>

      <p className="mx-auto mt-8 max-w-xl text-center text-sm leading-relaxed text-slate-500 text-pretty">
        {t.rich('legalNotice', legalLinks)}
      </p>
    </div>
  );
}
