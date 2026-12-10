"use client";
import { useState } from "react";
import { Link } from "@/routing";
import { Trash2, ShoppingBag, Lock, Loader2, ShieldCheck, Plus, CalendarDays, MapPin } from "lucide-react";
import { useTranslations } from 'next-intl';
import Button from "@/components/Button";
import { getPassBgColor, getPassStyle, passLabel } from "@/lib/passes";

const SHADOW = "[filter:drop-shadow(0_18px_24px_rgba(15,23,42,0.10))_drop-shadow(0_1px_2px_rgba(15,23,42,0.06))]";

// The cart screen: what is in it, the order summary and checkout. Data and actions come from the page.
export default function CartView({ items, loading, priceOf, total, isPaying, onCheckout, onRemove, onClear }) {
  const t = useTranslations('Cart');
  const tIndex = useTranslations('Index');
  const [agreed, setAgreed] = useState(false);

  if (loading) {
    return (
      <div className="flex justify-center py-24" role="status">
        <Loader2 className="animate-spin text-salsa-pink" size={40} />
      </div>
    );
  }

  if (!items.length) {
    return (
      <section className="mx-auto max-w-2xl rounded-3xl border-2 border-dashed border-salsa-mint bg-white/60 px-6 py-16 md:py-20 text-center animate-in fade-in duration-500">
        <span className="mx-auto mb-5 flex w-16 h-16 items-center justify-center rounded-full bg-salsa-mint/25 text-teal-700">
          <ShoppingBag size={30} />
        </span>
        <h2 className="font-bebas text-4xl md:text-5xl leading-none tracking-wide text-slate-900 uppercase">{t('emptyTitle')}</h2>
        <Button href="/tickets" variant="primary" size="lg" className="mt-8">{t('browseBtn')}</Button>
      </section>
    );
  }

  // One receipt line per pass type: how many, and what they add up to.
  const lines = Object.entries(items.reduce((acc, item) => {
    const line = acc[item.passType] || { count: 0, sum: 0 };
    acc[item.passType] = { count: line.count + 1, sum: line.sum + priceOf(item) };
    return acc;
  }, {}));

  return (
    <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-start">

      {/* PASSES */}
      <section className="lg:col-span-7 xl:col-span-8" aria-label={t('headerTitle')}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <Button href="/tickets" variant="outline" size="sm" icon={Plus} className="bg-white">{t('getMoreBtn')}</Button>
          <Button onClick={onClear} variant="ghost" size="sm" className="-mr-2 sm:mr-0 text-slate-500 hover:!text-red-600">{t('clearBtn')}</Button>
        </div>

        <ul className="flex flex-col gap-5">
          {items.map(item => (
            <li key={item.id} className={`${SHADOW} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
              {/* A pass, like the one on the tickets page: details on the left, a price stub on the right, notched at the tear line. */}
              <article className="ticket-notched [--stub:7.25rem] sm:[--stub:10rem] [--notch:12px] [--n1x:calc(100%_-_var(--stub))] [--n1y:0px] [--n2x:calc(100%_-_var(--stub))] [--n2y:100%] grid grid-cols-[minmax(0,1fr)_var(--stub)] rounded-3xl bg-white">

                <div className="relative min-w-0 overflow-hidden p-5 sm:p-7">
                  <span aria-hidden="true" className="pointer-events-none select-none absolute right-5 -bottom-3 hidden xl:block font-bebas text-[6rem] leading-none text-transparent [-webkit-text-stroke:2px_#e9eef4]">
                    {item.festivalYear}
                  </span>

                  <div className="relative">
                    <span className={`inline-flex rounded-full px-3.5 pt-1.5 pb-1 font-bebas text-lg sm:text-xl leading-none tracking-wide ${getPassStyle(item.passType)}`}>
                      {passLabel(item.passType, t)}
                    </span>
                    <h3 title={item.userName} className="mt-3 truncate text-xl sm:text-2xl font-black uppercase leading-tight text-slate-900">
                      {item.userName}
                    </h3>

                    <dl className="mt-4 pt-4 border-t border-dashed border-slate-200 flex flex-col sm:flex-row sm:flex-wrap gap-x-6 gap-y-2">
                      <div className="flex items-center gap-2">
                        <dt className="sr-only">{tIndex('hero.date')}</dt>
                        <CalendarDays size={16} aria-hidden="true" className="shrink-0 text-salsa-pink-deep" />
                        <dd className="pt-0.5 font-bebas text-lg sm:text-xl leading-none tracking-wide text-slate-800">{tIndex('hero.date')} {item.festivalYear}</dd>
                      </div>
                      <div className="flex items-center gap-2">
                        <dt className="sr-only">{tIndex('hero.location')}</dt>
                        <MapPin size={16} aria-hidden="true" className="shrink-0 text-salsa-pink-deep" />
                        <dd className="pt-0.5 font-bebas text-lg sm:text-xl leading-none tracking-wide uppercase text-slate-800">{tIndex('hero.location')}</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <div className="relative flex items-center justify-center rounded-r-3xl border-l-2 border-dashed border-slate-300 bg-slate-50 px-2">
                  <button
                    type="button"
                    onClick={() => onRemove(item.id, item.userName)}
                    aria-label={`${t('removeBtn')}: ${item.userName}`}
                    title={t('removeBtn')}
                    className="absolute top-2 right-2 grid w-8 h-8 place-items-center rounded-full text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                  <p className="flex items-baseline gap-1">
                    <span className="sr-only">{t('priceLbl')}: </span>
                    <span className="text-3xl sm:text-4xl font-black tracking-tight tabular-nums text-slate-900">{priceOf(item)}</span>
                    <span className="text-base sm:text-lg font-bold text-slate-400">€</span>
                  </p>
                </div>
              </article>
            </li>
          ))}
        </ul>
      </section>

      {/* SUMMARY: a receipt with a torn bottom edge */}
      <aside className={`lg:col-span-5 xl:col-span-4 lg:sticky lg:top-28 ${SHADOW}`} aria-labelledby="summary-heading">
        <div className="receipt-edge rounded-t-3xl bg-white px-6 sm:px-8 pt-7 sm:pt-8 pb-11">
          <h2 id="summary-heading" className="font-bebas text-3xl sm:text-4xl leading-none tracking-wide text-slate-900 uppercase">{t('summaryTitle')}</h2>

          <ul className="mt-6 space-y-3.5">
            {lines.map(([type, { count, sum }]) => (
              <li key={type} className="flex items-baseline gap-2.5 text-sm">
                <span aria-hidden="true" className={`w-2 h-2 shrink-0 self-center rounded-full ${getPassBgColor(type)}`} />
                <span className="font-semibold text-slate-700">{passLabel(type, t)}</span>
                <span className="font-semibold tabular-nums text-slate-400">× {count}</span>
                <span aria-hidden="true" className="flex-1 min-w-4 border-b-2 border-dotted border-slate-200" />
                <span className="font-bold tabular-nums text-slate-900">{sum} €</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 pt-5 border-t-2 border-dashed border-slate-200 flex items-end justify-between gap-4">
            <span className="pb-1 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">{t('totalDue')}</span>
            <span className="font-bebas text-5xl sm:text-6xl leading-none tracking-wide tabular-nums text-slate-900">{total} €</span>
          </div>

          <label className="mt-6 flex items-start gap-3 cursor-pointer text-sm text-slate-600">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 w-5 h-5 shrink-0 cursor-pointer accent-salsa-pink"
            />
            <span>
              {t.rich('agreeTerms', {
                terms: (chunks) => <Link href="/terms" target="_blank" className="font-semibold text-slate-900 underline underline-offset-2 hover:text-salsa-pink-deep">{chunks}</Link>,
                privacy: (chunks) => <Link href="/privacy" target="_blank" className="font-semibold text-slate-900 underline underline-offset-2 hover:text-salsa-pink-deep">{chunks}</Link>,
              })}
            </span>
          </label>

          <Button onClick={onCheckout} isLoading={isPaying} disabled={isPaying || !agreed} variant="primary" size="lg" icon={Lock} className="mt-5 w-full">
            {t('proceedBtn')}
          </Button>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500">
            <ShieldCheck size={15} aria-hidden="true" className="text-emerald-600" /> {t('secureChk')}
          </p>
        </div>
      </aside>
    </div>
  );
}
