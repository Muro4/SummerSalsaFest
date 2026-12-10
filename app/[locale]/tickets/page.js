"use client";

import { useState, useEffect, useRef } from "react";
import { appCheckHeaders, auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useRouter } from "@/routing";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Button from "@/components/Button";
import PageHeader from "@/components/ui/PageHeader";
import AuthModal from "@/components/AuthModal";
import { usePopup } from "@/components/PopupProvider";
import { useTranslations } from 'next-intl';
import { CalendarDays, MapPin } from "lucide-react";
import { ON_SITE_FULL_PASS, getPriceAtDate, pricingTable, isSalesOpen } from "@/lib/pricing";
import { getActiveFestivalYear } from "@/lib/utils";

export default function TicketPage() {
  const t = useTranslations('Tickets');
  const tIndex = useTranslations('Index');
  const autoSalesOpen = isSalesOpen();
  
  /* Component State */
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [realName, setRealName] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [salesEnabled, setSalesEnabled] = useState(true);
  
  // State to hold the dynamically calculated price for hydration safety
  const [fullPassPrice, setFullPassPrice] = useState("...");
  // Which row of the price schedule applies today (null until calculated on the client).
  const [currentTier, setCurrentTier] = useState(null);
  const [festivalYear, setFestivalYear] = useState(2026);

  // On phones the ticket's tear line sits under the main part; tell the notch mask where.
  const ticketRef = useRef(null);
  const ticketMainRef = useRef(null);
  useEffect(() => {
    const main = ticketMainRef.current;
    if (!main || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      ticketRef.current?.style.setProperty("--ticket-cut-y", `${main.offsetHeight}px`);
    });
    observer.observe(main);
    return () => observer.disconnect();
  }, []);

  const router = useRouter();
  const { showPopup } = usePopup();

  /* Input validation criteria - PHASE 3 FIX: Cyrillic Support & Length matching server */
  const isValidNameChars = /^[\p{L}\s\-']+$/u.test(realName);
  const isWithinWordLimit = realName.trim().split(/\s+/).length <= 5;
  const isWithinLengthLimit = realName.length <= 150;
  const isNameInvalid = realName.length > 0 && (!isValidNameChars || !isWithinWordLimit || !isWithinLengthLimit);

  /* Track Firebase Auth Initialization */
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, () => {
      setIsAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  /* Calculate dynamic pricing exclusively on the client to prevent hydration errors */
  useEffect(() => {
    // Add 5€ markup for direct website purchases
    const base = getPriceAtDate('Full Pass');
    setFullPassPrice(base + 5);
    const tier = pricingTable['Full Pass'].indexOf(base);
    setCurrentTier(tier === -1 ? null : tier);
    setFestivalYear(getActiveFestivalYear());
  }, []);

  /* System sales configuration listener */
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, "settings", "system"), 
      (snap) => {
        if (snap.exists()) {
          setSalesEnabled(snap.data().salesEnabled);
        }
      },
      (err) => {
        console.error("Kill switch sync error:", err.message);
        setSalesEnabled(true);
      }
    );
    return () => unsub();
  }, []);

  /* Submit the pass; the server checks sales status and the 5-pass limit. */
  const showLimitPopup = () => showPopup({
    type: "info",
    title: t('limitTitle'),
    message: t('limitMsgUser'),
    confirmText: t('applyBtn'),
    cancelText: t('cancelBtn'),
    onConfirm: () => router.push("/apply")
  });

  const executeCheckout = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/tickets/create', {
        method: 'POST',
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await auth.currentUser.getIdToken()}`, ...(await appCheckHeaders()) },
        body: JSON.stringify({ tickets: [{ userName: realName, passType: 'Full Pass' }] })
      });
      if (res.ok) return router.push("/cart");
      const { error } = await res.json().catch(() => ({}));
      if (error === "purchaseLimit") return showLimitPopup();
      const message = error === "salesPaused" ? t('salesPausedMsg') : t('errGeneric');
      showPopup({ type: "error", title: t('errTitle'), message, confirmText: t('closeBtn') });
    } catch {
      showPopup({ type: "error", title: t('errTitle'), message: t('errGeneric'), confirmText: t('closeBtn') });
    } finally {
      setLoading(false);
    }
  };

  /* Checkout Entry Point */
  const handleAddToCart = async () => {
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
      setShowModal(true);
      return;
    }
    await executeCheckout();
  };

  const fullPrices = pricingTable['Full Pass'];
  const tiers = [
    { label: t('colUntil', { date: "31.03" }), price: fullPrices[0] + 5 },
    { label: t('colUntil', { date: "31.05" }), price: fullPrices[1] + 5 },
    { label: t('colUntil', { date: "29.07" }), price: fullPrices[2] + 5 },
    { label: t('colOnSpot'), price: ON_SITE_FULL_PASS },
  ];
  const hasPrice = typeof fullPassPrice === 'number';
  const salesBlocked = !salesEnabled || !autoSalesOpen;

  return (
    <main className="min-h-screen flex flex-col bg-salsa-white font-montserrat">
      <Navbar />
      <AuthModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
      />

      <PageHeader display title={t('buyPassTitle')} />

      <div className="flex-grow w-full px-4 sm:px-6 pb-20 md:pb-28">

        {/* PRICE SCHEDULE */}
        <section aria-labelledby="schedule-heading" className="mx-auto max-w-4xl mb-10 md:mb-14 animate-in fade-in duration-500">
          <h2 id="schedule-heading" className="mb-4 text-center text-xs font-bold uppercase tracking-[0.14em] text-slate-500">{t('pricingScheduleHeading')}</h2>
          <div className="rounded-2xl bg-white ring-1 ring-slate-900/5 shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)] overflow-hidden">
            <table className="w-full table-auto sm:table-fixed text-center">
              <thead>
                <tr className="bg-slate-50 text-[11px] sm:text-xs font-bold uppercase tracking-[0.08em] sm:tracking-[0.12em] text-slate-500">
                  {tiers.map((tier, i) => (
                    <th key={tier.label} scope="col" className={`px-1.5 sm:px-3 py-3 sm:py-4 align-top border-b border-slate-200 ${i > 0 ? "border-l border-slate-100" : ""} ${currentTier === i ? "bg-salsa-pink/10 text-salsa-pink-deep" : ""}`}>
                      <span className="block">{tier.label}</span>
                      {currentTier === i && (
                        <span className="mt-1.5 inline-block rounded-full bg-salsa-pink-deep px-2 py-0.5 text-[10px] sm:text-[11px] font-black tracking-wider text-white">{t('nowLabel')}</span>
                      )}
                    </th>
                  ))}
                  <th scope="col" className="px-1.5 sm:px-3 py-3 sm:py-4 align-top border-b border-l border-slate-200 border-l-slate-100">{t('colPromoter')}</th>
                </tr>
              </thead>
              <tbody>
                <tr className="text-base sm:text-xl font-bold tabular-nums">
                  {tiers.map((tier, i) => {
                    const isCurrent = currentTier === i;
                    const isPast = currentTier !== null && i < currentTier;
                    return (
                      <td
                        key={tier.label}
                        aria-current={isCurrent ? "true" : undefined}
                        className={`px-1.5 sm:px-3 py-4 sm:py-5 whitespace-nowrap ${i > 0 ? "border-l border-slate-100" : ""} ${isCurrent ? "bg-salsa-pink/[0.06] text-slate-900" : isPast ? "text-slate-400 line-through decoration-slate-300 font-semibold" : "text-slate-900"}`}
                      >
                        {tier.price} €
                      </td>
                    );
                  })}
                  <td className="px-1.5 sm:px-3 py-4 sm:py-5 border-l border-slate-100">
                    <span className="flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 whitespace-nowrap">
                      {hasPrice && <span className="text-xs sm:text-base font-semibold text-slate-400 line-through decoration-slate-300">{fullPassPrice} €</span>}
                      <span className="text-teal-700">{hasPrice ? fullPassPrice - 5 : '...'} €</span>
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* THE TICKET: main part + tear-off stub with the attendee form */}
        {/* drop-shadow (not box-shadow) so the shadow follows the punched-out notches */}
        <div className="mx-auto max-w-5xl [filter:drop-shadow(0_24px_30px_rgba(15,23,42,0.14))_drop-shadow(0_2px_4px_rgba(15,23,42,0.06))]">
        <section
          ref={ticketRef}
          aria-labelledby="pass-name"
          className="ticket-notched [--n1x:0px] [--n1y:var(--ticket-cut-y,-100px)] [--n2x:100%] [--n2y:var(--ticket-cut-y,-100px)] lg:[--notch:16px] lg:[--n1x:calc(100%-25rem)] lg:[--n1y:0px] lg:[--n2x:calc(100%-25rem)] lg:[--n2y:100%] relative grid lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] rounded-3xl bg-white animate-in fade-in slide-in-from-bottom-4 duration-500"
        >

          {/* MAIN PART */}
          <div ref={ticketMainRef} className="relative overflow-hidden p-6 sm:p-10 lg:p-12">
            <span aria-hidden="true" className="pointer-events-none select-none absolute right-6 top-4 hidden sm:block font-bebas text-[8rem] leading-none text-transparent [-webkit-text-stroke:2px_#e2e8f0]">
              {festivalYear}
            </span>

            <div className="relative">
              <h2 id="pass-name" className="inline-flex rounded-full bg-salsa-pink-deep px-5 py-2 font-bebas text-3xl sm:text-4xl leading-none tracking-wide text-white shadow-[0_8px_18px_-10px_rgba(208,58,120,0.8)]">
                {t('passes.fullName')}
              </h2>

              <p className="mt-6 flex items-baseline gap-2" aria-live="polite">
                <span className="text-6xl sm:text-7xl font-black tracking-tight tabular-nums text-slate-900">{fullPassPrice}</span>
                <span className="text-2xl sm:text-3xl font-bold text-slate-400">€</span>
              </p>

              <p className="mt-5 max-w-md text-[15px] leading-relaxed text-slate-600">
                {t('passes.fullDesc')}
              </p>

              <dl className="mt-8 pt-6 border-t border-dashed border-slate-200 grid gap-3 sm:grid-cols-2 sm:gap-6">
                <div className="flex items-start gap-2.5">
                  <dt className="sr-only">{tIndex('hero.date')}</dt>
                  <CalendarDays size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-salsa-pink-deep" />
                  <dd className="font-bebas text-2xl leading-none tracking-wide text-slate-900">{tIndex('hero.date')} {festivalYear}</dd>
                </div>
                <div className="flex items-start gap-2.5">
                  <dt className="sr-only">{tIndex('hero.location')}</dt>
                  <MapPin size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-salsa-pink-deep" />
                  <dd>
                    <span className="block font-bebas text-2xl leading-none tracking-wide text-slate-900 uppercase">{tIndex('hero.location')}</span>
                    <span className="mt-1 block text-sm text-slate-600">{tIndex('hero.venue')}</span>
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* STUB: perforated edge with notches, then the attendee form */}
          <form
            onSubmit={(e) => { e.preventDefault(); handleAddToCart(); }}
            className="relative flex flex-col justify-start gap-6 p-6 sm:p-10 lg:p-12 bg-slate-50 rounded-b-3xl lg:rounded-bl-none lg:rounded-r-3xl border-t-2 lg:border-t-0 lg:border-l-2 border-dashed border-slate-300"
          >

            <h3 className="font-bebas text-4xl sm:text-5xl leading-none tracking-wide text-slate-900">{t('verifyTitle')}</h3>

            <div className="flex flex-col gap-2">
              <label htmlFor="attendee-name" className="text-xs font-bold uppercase tracking-[0.12em] text-slate-600">{t('nameLabel')}</label>
              <input
                id="attendee-name"
                type="text"
                autoComplete="name"
                placeholder={t('namePlaceholder')}
                required
                maxLength={150} // Matches the server limit
                aria-invalid={isNameInvalid || undefined}
                aria-describedby={isNameInvalid ? "attendee-name-error" : undefined}
                className={`w-full h-14 px-4 rounded-2xl border bg-white text-base font-semibold uppercase text-slate-900 placeholder:text-slate-400 outline-none transition-[border-color,box-shadow] focus:ring-4 ${isNameInvalid ? 'border-red-400 focus:border-red-500 focus:ring-red-500/10' : 'border-slate-200 focus:border-slate-900 focus:ring-slate-900/5'}`}
                onChange={e => setRealName(e.target.value)}
              />
              {isNameInvalid && (
                <p id="attendee-name-error" className="text-sm font-medium text-red-600">
                  {!isWithinWordLimit ? t('nameErrorWords') : t('nameErrorChars')}
                </p>
              )}
            </div>

            <Button
              type="submit"
              variant={salesBlocked ? "secondary" : "primary"}
              size="lg"
              isLoading={loading}
              disabled={isAuthLoading || !realName || isNameInvalid || loading || salesBlocked}
              className="w-full whitespace-normal"
            >
              {!autoSalesOpen ? t('salesClosedMsg') : !salesEnabled ? t('salesPausedMsg') : t('addBtn')}
            </Button>
          </form>

        </section>
        </div>
      </div>

      <Footer />
    </main>
  );
}