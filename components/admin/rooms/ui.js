"use client";
import { cloneElement, useId, useState } from "react";
import { useTranslations } from "next-intl";
import Button from "@/components/Button";

// Shared pieces for the hotel admin views. Everything sits on a 4-point scale:
// spacing 4/8/12/16/24, type 12/16/20/24/36, radii 8/12/16/24, controls 32/40px tall.

export const inputClass = "h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-base text-slate-900 shadow-sm outline-none transition-colors placeholder:text-slate-400 focus:border-salsa-pink focus:ring-2 focus:ring-salsa-pink/20 disabled:cursor-not-allowed disabled:opacity-50";
export const labelClass = "text-xs font-bold uppercase tracking-widest text-slate-500";

export function Field({ label, hint, className = "", children }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={id} className={labelClass}>{label}</label>
      {cloneElement(children, { id, "aria-describedby": hintId })}
      {hint && <p id={hintId} className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Alert({ tone = "error", children }) {
  const tones = { error: "border-rose-200 bg-rose-50 text-rose-700", success: "border-emerald-200 bg-emerald-50 text-emerald-700", warning: "border-amber-200 bg-amber-50 text-amber-800" };
  return <p role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-xs font-bold ${tones[tone]}`}>{children}</p>;
}

// Two-step destructive action that stays inside the open dialog (no stacked popup).
export function ConfirmAction({ label, question, confirmLabel, icon, disabled, onConfirm }) {
  const t = useTranslations("RoomSystem");
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button size="sm" variant="danger" icon={icon} disabled={disabled} onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <div role="group" aria-label={question} className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-bold text-rose-700">{question}</span>
      <Button size="sm" variant="danger" className="!bg-rose-600 !text-white hover:!bg-rose-700" disabled={disabled} autoFocus onClick={onConfirm}>{confirmLabel}</Button>
      <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setAsking(false)}>{t("keep")}</Button>
    </div>
  );
}

export function DialogActions({ start, children }) {
  return (
    <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap gap-2">{start}</div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">{children}</div>
    </div>
  );
}
