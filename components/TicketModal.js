"use client";
import { useState, useEffect } from "react";
import { createPortal } from "react-dom"; // <-- IMPORT CREATEPORTAL
import { auth } from "@/lib/firebase";
import { sendErrorKey } from "@/lib/ticket-email";
import { downloadTicketPdf } from "@/lib/ticket-download";

import { usePopup } from "@/components/PopupProvider"; 
import { Send, Mail, Loader2, X, ChevronLeft, ChevronRight, Download } from "lucide-react";
import PassTicket from "@/components/PassTicket";

// Round glass buttons on the dark backdrop (close, previous, next).
const ROUND = "grid place-items-center rounded-full bg-white/10 text-white backdrop-blur-md transition-colors hover:bg-white/25 outline-none focus-visible:ring-2 focus-visible:ring-white";
import { useLocale, useTranslations } from 'next-intl';

// --- REUSABLE TICKET VIEW ---
function TicketView({ ticket, index, totalTickets, onUpdateDesktopTicket, isMobile, t }) {
  const [recipientEmail, setRecipientEmail] = useState(ticket.guestEmail || "");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [addingToWallet, setAddingToWallet] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const { showPopup } = usePopup();
  const locale = useLocale();

  // Sync email input when navigating between tickets
  useEffect(() => {
    setRecipientEmail(ticket.guestEmail || "");
  }, [ticket.id, ticket.guestEmail]);

  // The PDF is built on the server from the ticket itself (lib/ticket-pdf.js), the same file
  // that the send button emails.
  const handleDownloadPDF = async () => {
    setDownloading(true);
    try {
      await downloadTicketPdf(ticket.id, locale);
    } catch {
      showPopup({ type: "error", title: t('errExportTitle'), message: t('errExportMsg'), confirmText: t('btnClose') });
    } finally {
      setDownloading(false);
    }
  };

  const handleAddToWallet = async () => {
    setAddingToWallet(true);
    try {
      // 🔒 SECURITY CHECK: Grab the secure token
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const headers = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/google-wallet", {
        method: "POST", 
        headers, 
        body: JSON.stringify({ ticket })
      });
      const data = await res.json();
      if (data.url) window.open(data.url, "_blank"); 
      else throw new Error(data.error || "No URL returned");
    } catch (err) {
      showPopup({ type: "error", title: t('errWalletTitle'), message: t('errWalletMsg'), confirmText: t('btnClose') });
    } finally {
      setAddingToWallet(false);
    }
  };

  const handleSendTicketEmail = async () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!recipientEmail || !emailRegex.test(recipientEmail)) { 
      showPopup({ type: "error", title: t('errEmailValidTitle'), message: t('errEmailValidMsg'), confirmText: t('btnTryAgain') }); 
      return; 
    }
    
    setSendingEmail(true);
    try {
      // The server builds the PDF from the ticket in the database; only its id travels.
      // 🔒 SECURITY CHECK: Grab the secure token
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const headers = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const response = await fetch("/api/send-ticket", { 
        method: "POST", 
        headers, 
        body: JSON.stringify({ email: recipientEmail, ticket: { id: ticket.id }, locale }) 
      });
      
      if (!response.ok) {
        const { error } = await response.json().catch(() => ({}));
        showPopup({ type: "error", title: t('errSendTitle'), message: t(sendErrorKey(error)), confirmText: t('btnClose') });
        return;
      }

      if (onUpdateDesktopTicket) {
        onUpdateDesktopTicket(prev => ({ 
          ...prev, 
          emailSentCount: (prev.emailSentCount || 0) + 1,
          guestEmail: recipientEmail 
        }));
      }
      
      showPopup({ type: "success", title: t('successSentTitle'), message: t('successSentMsg', { email: recipientEmail }), confirmText: t('btnDone') });
      // Removed setRecipientEmail("") so the updated email stays visible in the input
    } catch (err) {
      showPopup({ type: "error", title: t('errPdfTitle'), message: t('errPdfMsg'), confirmText: t('btnClose') });
    } finally {
      setSendingEmail(false);
    }
  };

  const sent = ticket.emailSentCount > 0;
  const inputId = `delivery-email-${ticket.id}-${isMobile ? "m" : "d"}`;

  return (
    <div className="flex flex-col gap-4 w-full items-center relative z-10" onClick={(e) => e.stopPropagation()}>

      {isMobile && totalTickets > 1 && (
        <p className="flex items-center gap-2 text-xs font-semibold text-white/70 shrink-0">
          <ChevronLeft size={16} aria-hidden="true" /> {t('swipeToView')} <ChevronRight size={16} aria-hidden="true" />
        </p>
      )}

      {/* The same ticket as on the payment success page */}
      <div id={`ticket-card-${ticket.id}`} className="w-full md:w-[52rem]">
        <PassTicket ticket={ticket} />
      </div>

      {/* CONTROLS */}
      <div className="w-full max-w-[22rem] md:max-w-[52rem] rounded-3xl bg-white p-5 md:p-6 shadow-2xl flex flex-col gap-4">
        <div className="flex flex-col md:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={downloading}
            className="flex-1 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 text-xs font-black uppercase tracking-[0.12em] text-slate-900 ring-2 ring-slate-200 transition-colors hover:ring-slate-900 outline-none focus-visible:ring-salsa-pink"
          >
            {downloading ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />} {t('btnDownloadPdf')}
          </button>
          <button
            type="button"
            onClick={handleAddToWallet}
            disabled={addingToWallet}
            className="md:hidden flex-1 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-black px-4 text-xs font-black uppercase tracking-[0.12em] text-white transition-colors hover:bg-slate-800 disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2"
          >
            {addingToWallet ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : (
              <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#fff" d="M37 13H11c-2.2 0-4 1.8-4 4v14c0 2.2 1.8 4 4 4h26c2.2 0 4-1.8 4-4V17c0-2.2-1.8-4-4-4zm-4 15c-1.7 0-3-1.3-3-3s1.3-3 3-3 3 1.3 3 3-1.3 3-3 3z"/></svg>
            )}
            {t('btnSaveWallet')}
          </button>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); handleSendTicketEmail(); }} className="border-t border-slate-100 pt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={inputId} className="text-xs font-bold uppercase tracking-[0.12em] text-slate-600">{t('lblDelivery')}</label>
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${sent ? "text-emerald-700" : "text-amber-700"}`}>
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${sent ? "bg-emerald-500" : "bg-amber-500"}`} />
              {sent ? t('statusSent', { count: ticket.emailSentCount }) : t('statusNotSent')}
            </span>
          </div>
          <div className="relative flex items-center">
            <Mail size={18} aria-hidden="true" className="pointer-events-none absolute left-4 text-slate-400" />
            <input
              id={inputId}
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={50}
              placeholder={t('placeholderEmail')}
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              className="w-full h-13 rounded-2xl border border-slate-200 bg-slate-50 pl-11 pr-28 text-base md:text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition-[border-color,background-color,box-shadow] focus:bg-white focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5"
            />
            <button
              type="submit"
              disabled={sendingEmail}
              className="absolute right-1.5 inline-flex h-10 items-center gap-1.5 rounded-xl bg-salsa-pink-deep px-4 text-xs font-black uppercase tracking-[0.1em] text-white transition-colors hover:bg-salsa-pink-deeper disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2"
            >
              {sendingEmail ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />} {t('btnSend')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// --- MAIN WRAPPER ---
export default function TicketModal({ ticket: activeTicket, ticketsList, setTicket, onClose }) {
  const t = useTranslations('TicketModal');
  const [mounted, setMounted] = useState(false); // portal renders only on the client
  const currentIndex = ticketsList.findIndex(t => t.id === activeTicket.id);

  // Set mounted to true on component mount
  useEffect(() => {
    setMounted(true);
  }, []);

  // Focus moves into the viewer, and back to whatever opened it on close.
  useEffect(() => {
    if (!mounted) return;
    const opener = document.activeElement;
    // phones and desktop each have their own close button; focus the one that is showing
    [...document.querySelectorAll("[data-ticket-close]")].find(el => el.getClientRects().length > 0)?.focus();
    return () => opener?.focus?.();
  }, [mounted]);

  // BODY SCROLL LOCK Logic
  useEffect(() => {
    const originalOverflow = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow || 'unset';
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "ArrowRight" && currentIndex < ticketsList.length - 1) setTicket(ticketsList[currentIndex + 1]);
      else if (e.key === "ArrowLeft" && currentIndex > 0) setTicket(ticketsList[currentIndex - 1]);
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentIndex, ticketsList, setTicket, onClose]);

  useEffect(() => {
    if (mounted) {
      const el = document.getElementById(`mobile-slide-${activeTicket.id}`);
      if (el) el.scrollIntoView({ behavior: 'instant', inline: 'center' });
    }
  }, [activeTicket.id, mounted]);

  // Don't render anything on the server to prevent hydration mismatch with portals
  if (!mounted) return null;

  // <-- WRAPPED THE ENTIRE RETURN IN CREATEPORTAL
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t('viewer')} className="fixed inset-0 z-[100] flex font-montserrat items-center justify-center">
      <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-xl animate-in fade-in duration-300 cursor-pointer" onClick={onClose} />
      

      {/* DESKTOP: one pass with arrows */}
      <div className="hidden md:flex relative flex-col items-center justify-center p-8 z-[105] max-h-[100dvh] overflow-y-auto" onClick={onClose}>
        <div className="w-full flex items-center justify-between mb-4 px-20" onClick={(e) => e.stopPropagation()}>
          <span className="text-sm font-bold tabular-nums text-white/60">{ticketsList.length > 1 ? t('countOfTotal', { current: currentIndex + 1, total: ticketsList.length }) : ""}</span>
          <button data-ticket-close type="button" onClick={onClose} aria-label={t('btnClose')} className={`${ROUND} w-11 h-11`}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setTicket(ticketsList[currentIndex - 1]); }}
            disabled={currentIndex <= 0}
            aria-label={t('prevPass')}
            className={`${ROUND} w-14 h-14 shrink-0 disabled:opacity-20 disabled:cursor-not-allowed`}
          >
            <ChevronLeft size={28} aria-hidden="true" />
          </button>

          <TicketView ticket={activeTicket} index={currentIndex} totalTickets={ticketsList.length} onUpdateDesktopTicket={setTicket} isMobile={false} t={t} />

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setTicket(ticketsList[currentIndex + 1]); }}
            disabled={currentIndex >= ticketsList.length - 1}
            aria-label={t('nextPass')}
            className={`${ROUND} w-14 h-14 shrink-0 disabled:opacity-20 disabled:cursor-not-allowed`}
          >
            <ChevronRight size={28} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* PHONES: swipe between passes */}
      <button data-ticket-close type="button" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label={t('btnClose')} className={`md:hidden fixed top-4 right-4 z-[120] w-11 h-11 ${ROUND}`}>
        <X size={22} aria-hidden="true" />
      </button>

      <div className="flex md:hidden absolute inset-0 overflow-x-auto overflow-y-hidden snap-x snap-mandatory scrollbar-none z-[105] h-[100dvh]" onClick={onClose}>
        {ticketsList.map((ticketObj, i) => (
          <div id={`mobile-slide-${ticketObj.id}`} key={ticketObj.id} className="min-w-full w-full h-full px-4 snap-center snap-always shrink-0 overflow-y-auto overscroll-contain">
            <div className="min-h-full flex flex-col items-center justify-end pt-16 pb-6">
              <TicketView ticket={ticketObj} index={i} totalTickets={ticketsList.length} isMobile={true} t={t} />
            </div>
          </div>
        ))}
      </div>
    </div>,
    document.body // <-- ATTACHES TO BODY
  );
}