"use client";
import { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { useTranslations } from 'next-intl';
import Button from "@/components/Button";

const TONES = {
  error: { icon: AlertCircle, badge: "bg-red-50 text-red-600" },
  success: { icon: CheckCircle2, badge: "bg-emerald-50 text-emerald-600" },
  info: { icon: Info, badge: "bg-salsa-mint/25 text-teal-700" },
};

// 1. Create the Context
const PopupContext = createContext();

// 2. Create the Provider Component
export function PopupProvider({ children }) {
  const t = useTranslations('Popup');
  const [popup, setPopup] = useState(null);
  const confirmRef = useRef(null);

  // OPTIMIZATION: Lock body scroll when modal is open (Crucial for mobile UX)
  useEffect(() => {
    if (popup) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => { document.body.style.overflow = 'unset'; };
  }, [popup]);

  const showPopup = useCallback(({
    type = "info",
    title,
    message,
    confirmText,
    cancelText,
    onConfirm = null
  }) => {
    setPopup({
      type,
      title,
      message,
      // TRANSLATION: Fallback to translated defaults if none are provided
      confirmText: confirmText || t('defaultOk'),
      cancelText: cancelText || t('defaultCancel'),
      onConfirm
    });
  }, [t]);

  const closePopup = useCallback(() => setPopup(null), []);
  const context = useMemo(() => ({ showPopup }), [showPopup]);

  // Escape closes the dialog; focus lands on its main button so keyboard users can act right away.
  useEffect(() => {
    if (!popup) return;
    const previous = document.activeElement;
    confirmRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") closePopup(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [popup, closePopup]);

  const handleConfirm = () => {
    if (popup.onConfirm) popup.onConfirm();
    closePopup();
  };

  const tone = popup && TONES[popup.type] ? TONES[popup.type] : TONES.info;
  const Icon = tone.icon;

  return (
    <PopupContext.Provider value={context}>
      {children}

      {popup && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-6 font-montserrat">
          <div
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-[2px] animate-in fade-in duration-200"
            onClick={closePopup}
          />

          <div
            role={popup.type === "error" || popup.onConfirm ? "alertdialog" : "dialog"}
            aria-modal="true"
            aria-labelledby="popup-title"
            aria-describedby="popup-message"
            className="relative w-full max-w-sm max-h-[90vh] overflow-y-auto custom-scrollbar rounded-3xl bg-white p-7 sm:p-8 text-center shadow-[0_32px_80px_-24px_rgba(15,23,42,0.55)] animate-in fade-in zoom-in-95 duration-300"
          >
            <div className={`mx-auto mb-5 w-14 h-14 rounded-full flex items-center justify-center ${tone.badge}`}>
              <Icon size={28} />
            </div>

            <h2 id="popup-title" className="font-bebas text-4xl leading-none tracking-wide text-slate-900 uppercase text-balance">
              {popup.title}
            </h2>

            <p id="popup-message" className="mt-3 text-sm leading-relaxed text-slate-600 text-pretty">
              {popup.message}
            </p>

            <div className="mt-7 flex gap-3">
              {popup.onConfirm && (
                <Button variant="outline" size="md" onClick={closePopup} className="flex-1 whitespace-normal">
                  {popup.cancelText}
                </Button>
              )}
              <Button
                ref={confirmRef}
                variant={popup.type === "error" ? "dangerSolid" : "secondary"}
                size="md"
                onClick={handleConfirm}
                className="flex-1 whitespace-normal"
              >
                {popup.confirmText}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PopupContext.Provider>
  );
}

// 3. Export custom hook
export const usePopup = () => useContext(PopupContext);