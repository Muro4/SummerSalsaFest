"use client";
import { useId, useRef, useState } from "react";
import { CalendarClock } from "lucide-react";
import { useTranslations } from "next-intl";
import RoomModal from "@/components/rooms/RoomModal";
import { usePopup } from "@/components/PopupProvider";
import { nameChangePolicy } from "@/lib/name-change";
import { roomError, roomRequest } from "@/lib/room-client";
import { getNow } from "@/lib/utils";
import { isAttendeeName } from "@/lib/validation";

const POLICY_STYLES = {
  free: "border-emerald-200 bg-emerald-50 text-emerald-700",
  fee: "border-amber-200 bg-amber-50 text-amber-700",
  closed: "border-rose-200 bg-rose-50 text-rose-700",
  admin: "border-slate-200 bg-slate-50 text-slate-700",
};

// Changes the pass owner of one ticket. The fee shown here is sent as expectedFee;
// the server recomputes it and refuses the change if the two differ.
// asAdmin: an admin renames without a fee and outside the July dates (the server checks the role).
export default function NameChangeDialog({ ticket, onClose, onSaved, asAdmin = false }) {
  const t = useTranslations("HistoryTab");
  const r = useTranslations("RoomSystem");
  const { showPopup } = usePopup();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const inputId = useId();
  const hintId = useId();

  const now = getNow();
  const policy = asAdmin ? { status: "admin", allowed: true, fee: 0 } : nameChangePolicy(ticket.festivalYear, now);
  const trimmed = name.trim();
  const invalid = !!name && !isAttendeeName(name);
  const unchanged = trimmed.toUpperCase() === (ticket.userName || "");
  const canSave = policy.allowed && isAttendeeName(name) && !unchanged && !saving;

  const save = async event => {
    event.preventDefault();
    if (!canSave || busy.current) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await roomRequest("/api/tickets/name", {
        ticketId: ticket.id, name: trimmed, expectedFee: policy.fee,
        // Lets the dev time machine reach the server; ignored outside development.
        ...(process.env.NODE_ENV === "development" ? { devNow: now.toISOString() } : {}),
      });
      onSaved?.(ticket.id, { userName: result.userName, nameChangeFees: result.nameChangeFees, nameChanges: result.nameChanges });
      onClose();
      showPopup({
        type: "success",
        title: t("renameSuccessTitle"),
        message: result.fee > 0 ? t("renameSuccessFee", { name: result.userName, fee: result.fee }) : t("renameSuccess", { name: result.userName }),
        confirmText: t("renameDone"),
      });
    } catch (err) {
      setError(roomError(r, err));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  return (
    <RoomModal title={t("renameTitle")} busy={saving} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4 p-1 font-montserrat">
        <div>
          <span className="block text-xs font-bold uppercase tracking-widest text-slate-500">{t("currentName")}</span>
          <span className="mt-1 block break-words text-base font-bold uppercase text-slate-900">{ticket.userName}</span>
          <span className="block font-mono text-xs text-slate-400">{ticket.ticketID}</span>
        </div>

        <p className={`flex items-start gap-2 rounded-xl border p-4 text-xs font-bold ${POLICY_STYLES[policy.status]}`}>
          <CalendarClock size={16} aria-hidden="true" className="shrink-0" />
          <span>{t(`policy_${policy.status}`, { fee: policy.fee })}</span>
        </p>

        {policy.allowed && (
          <div>
            <label htmlFor={inputId} className="block text-xs font-bold uppercase tracking-widest text-slate-500">{t("newName")}</label>
            <input
              id={inputId} type="text" maxLength={150} autoComplete="off" value={name} readOnly={saving}
              aria-invalid={invalid} aria-describedby={hintId}
              onChange={event => { setName(event.target.value.toUpperCase()); setError(""); }}
              className={`mt-2 h-12 w-full rounded-xl border bg-white px-4 text-base font-bold uppercase tracking-wide text-slate-900 shadow-sm outline-none transition-colors ${invalid ? "border-red-400 focus:border-red-500" : "border-gray-200 focus:border-slate-900"}`}
            />
            <p id={hintId} className={`mt-2 text-xs font-medium ${invalid ? "text-red-600" : "text-slate-500"}`}>
              {invalid ? t("nameInvalid") : t("renameHint")}
            </p>
          </div>
        )}

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-bold text-red-600">{error}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={saving} className="h-12 rounded-xl px-6 text-xs font-bold uppercase tracking-widest text-slate-500 transition-colors cursor-pointer hover:bg-gray-100 hover:text-slate-900 disabled:opacity-50">
            {t("cancel")}
          </button>
          {policy.allowed && (
            <button type="submit" disabled={!canSave} className="h-12 rounded-xl bg-salsa-pink px-6 text-xs font-bold uppercase tracking-widest text-white shadow-sm transition-colors cursor-pointer hover:bg-[#d03a78] disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? "…" : policy.fee > 0 ? t("confirmRenameFee", { fee: policy.fee }) : t("confirmRename")}
            </button>
          )}
        </div>
      </form>
    </RoomModal>
  );
}
