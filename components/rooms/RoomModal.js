"use client";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";

export default function RoomModal({ title, onClose, busy = false, wide = false, children }) {
  const t = useTranslations("RoomSystem");
  const titleId = useId();
  const panel = useRef(null);
  const latest = useRef({ onClose, busy });
  latest.current = { onClose, busy };
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const controls = () => [...panel.current.querySelectorAll("button, input, select, textarea, [tabindex='0']")].filter(node => !node.matches(":disabled"));
    (controls()[0] || panel.current).focus();
    const handleKey = event => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!latest.current.busy) latest.current.onClose();
      }
      if (event.key === "Tab") {
        const items = controls();
        const first = items[0];
        const last = items.at(-1);
        if (!first) { event.preventDefault(); panel.current.focus(); }
        else if (event.shiftKey && (document.activeElement === first || !panel.current.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !panel.current.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  // Light frosted overlay (no dark backdrop); spacing follows the 4-point scale.
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-white/60 p-4 font-montserrat backdrop-blur-sm animate-in fade-in duration-200" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-3xl border border-gray-100 bg-white text-slate-900 shadow-2xl outline-none animate-in zoom-in-95 duration-200 ${wide ? "max-w-5xl" : "max-w-xl"}`}>
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-gray-100 py-4 pl-6 pr-4">
          <h2 id={titleId} className="font-bebas text-3xl leading-10 tracking-wide uppercase">{title}</h2>
          <button type="button" aria-label={t("cancel")} disabled={busy} onClick={onClose} className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-pink-50 hover:text-salsa-pink focus-visible:outline-2 focus-visible:outline-salsa-pink disabled:cursor-not-allowed disabled:opacity-40"><X size={20} /></button>
        </header>
        <div className="overflow-y-auto p-6">{children}</div>
      </section>
    </div>, document.body
  );
}
