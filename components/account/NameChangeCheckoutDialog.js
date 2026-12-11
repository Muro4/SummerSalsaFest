"use client";
import { useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CreditCard } from "lucide-react";
import { useTranslations } from "next-intl";
import RoomModal from "@/components/rooms/RoomModal";
import { userNameChangePolicy } from "@/lib/name-change";
import { getPassStyle, passLabel } from "@/lib/passes";
import { roomError, roomRequest } from "@/lib/room-client";
import { devClock, getNow } from "@/lib/utils";
import { isAttendeeName } from "@/lib/validation";

// Passes an attendee may still put in someone else's name.
export const renamableTickets = (tickets, now = getNow()) =>
  tickets.filter(ticket => ticket.status === "active" && userNameChangePolicy(ticket.festivalYear, now).allowed);

// Step 1: which pass. Skipped when there is only one.
function PassPicker({ tickets, onPick, t }) {
  return (
    <div className="flex flex-col gap-3 p-1 font-montserrat">
      <p className="text-sm text-slate-600">{t("renamePick")}</p>
      <ul className="flex flex-col gap-2">
        {tickets.map(ticket => (
          <li key={ticket.id}>
            <button
              type="button"
              onClick={() => onPick(ticket.id)}
              className="group flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors cursor-pointer hover:border-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
            >
              <span className="min-w-0 flex-1">
                <span className={`inline-flex rounded-full px-3 pt-1 pb-0.5 font-bebas text-lg leading-none tracking-wide ${getPassStyle(ticket.passType)}`}>{passLabel(ticket.passType, t)}</span>
                <span className="mt-1.5 block truncate text-base font-black uppercase text-slate-900">{ticket.userName}</span>
                <span className="block font-mono text-xs font-bold tracking-[0.12em] text-slate-400">{t("lblId")} {ticket.ticketID}</span>
              </span>
              <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-slate-400 transition-colors group-hover:text-slate-900" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Step 2: the new name and the fee. The fee shown here is sent as expectedFee; the server
// recomputes it, opens a Stripe checkout and changes the name only once it is paid.
function NameStep({ ticket, onBack, onClose, paying, setPaying, t }) {
  const r = useTranslations("RoomSystem");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const busy = useRef(false);
  const inputId = useId();
  const hintId = useId();

  const now = getNow();
  const policy = userNameChangePolicy(ticket.festivalYear, now);
  const trimmed = name.trim();
  const invalid = !!name && !isAttendeeName(name);
  const unchanged = trimmed.toUpperCase() === (ticket.userName || "");
  const canPay = policy.allowed && isAttendeeName(name) && !unchanged && !paying;

  const pay = async event => {
    event.preventDefault();
    if (!canPay || busy.current) return;
    busy.current = true;
    setPaying(true);
    setError("");
    try {
      const { url } = await roomRequest("/api/tickets/name-checkout", {
        ticketId: ticket.id, name: trimmed, expectedFee: policy.fee,
        // Lets the dev time machine reach the server; ignored outside development.
        ...devClock(now),
      });
      window.location.assign(url);
    } catch (err) {
      setError(roomError(r, err));
      busy.current = false;
      setPaying(false);
    }
  };

  return (
    <form onSubmit={pay} className="flex flex-col gap-4 p-1 font-montserrat">
      <div>
        <span className="block text-xs font-bold uppercase tracking-widest text-slate-500">{t("renameCurrent")}</span>
        <span className="mt-1 block break-words text-base font-bold uppercase text-slate-900">{ticket.userName}</span>
        <span className="block font-mono text-xs text-slate-400">{passLabel(ticket.passType, t)} · {ticket.ticketID}</span>
      </div>

      <p className={`flex items-start gap-2 rounded-xl border p-4 text-xs font-bold ${policy.allowed ? "border-amber-200 bg-amber-50 text-amber-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
        <CreditCard size={16} aria-hidden="true" className="shrink-0" />
        <span>{policy.allowed ? t("renamePolicy", { fee: policy.fee }) : t("renameClosed")}</span>
      </p>

      {policy.allowed && (
        <div>
          <label htmlFor={inputId} className="block text-xs font-bold uppercase tracking-widest text-slate-500">{t("renameNew")}</label>
          <input
            id={inputId} type="text" maxLength={150} autoComplete="off" value={name} readOnly={paying} autoFocus
            aria-invalid={invalid} aria-describedby={hintId}
            onChange={event => { setName(event.target.value.toUpperCase()); setError(""); }}
            className={`mt-2 h-12 w-full rounded-xl border bg-white px-4 text-base font-bold uppercase tracking-wide text-slate-900 shadow-sm outline-none transition-colors ${invalid ? "border-red-400 focus:border-red-500" : "border-gray-200 focus:border-slate-900"}`}
          />
          <p id={hintId} className={`mt-2 text-xs font-medium ${invalid ? "text-red-600" : "text-slate-500"}`}>
            {invalid ? t("renameInvalid") : unchanged && trimmed ? r("errors.nameUnchanged") : t("renameHint")}
          </p>
        </div>
      )}

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-bold text-red-600">{error}</p>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        {onBack ? (
          <button type="button" onClick={onBack} disabled={paying} className="inline-flex h-12 items-center justify-center gap-1 rounded-xl px-4 text-xs font-bold uppercase tracking-widest text-slate-500 transition-colors cursor-pointer hover:bg-gray-100 hover:text-slate-900 disabled:opacity-50 sm:mr-auto">
            <ChevronLeft size={16} aria-hidden="true" /> {t("renameBack")}
          </button>
        ) : (
          <button type="button" onClick={onClose} disabled={paying} className="h-12 rounded-xl px-6 text-xs font-bold uppercase tracking-widest text-slate-500 transition-colors cursor-pointer hover:bg-gray-100 hover:text-slate-900 disabled:opacity-50 sm:ml-auto">
            {t("popCancel")}
          </button>
        )}
        {policy.allowed && (
          <button type="submit" disabled={!canPay} className="h-12 rounded-xl bg-salsa-pink px-6 text-xs font-bold uppercase tracking-widest text-white shadow-sm transition-colors cursor-pointer hover:bg-[#d03a78] disabled:cursor-not-allowed disabled:opacity-50">
            {paying ? t("renameRedirecting") : t("renamePay", { fee: policy.fee })}
          </button>
        )}
      </div>
    </form>
  );
}

// Change the holder of one of the attendee's passes: choose the pass, then enter the new name and pay.
// tickets: the live list of renamable passes, so a pass shows its current name.
export default function NameChangeCheckoutDialog({ tickets, onClose }) {
  const t = useTranslations("Account");
  const [selectedId, setSelectedId] = useState(tickets.length === 1 ? tickets[0].id : null);
  const [paying, setPaying] = useState(false);
  const ticket = tickets.find(item => item.id === selectedId);

  return (
    <RoomModal title={ticket ? t("renameTitle") : t("renamePickTitle")} busy={paying} onClose={onClose}>
      {ticket ? (
        <NameStep
          key={ticket.id}
          ticket={ticket}
          onBack={tickets.length > 1 ? () => setSelectedId(null) : null}
          onClose={onClose}
          paying={paying}
          setPaying={setPaying}
          t={t}
        />
      ) : (
        <PassPicker tickets={tickets} onPick={setSelectedId} t={t} />
      )}
    </RoomModal>
  );
}
