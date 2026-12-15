"use client";
import { useState } from "react";
import { Search, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Button from "@/components/Button";
import RoomModal from "@/components/rooms/RoomModal";
import { BOARD_OPTIONS } from "@/lib/constants";
import { canBookRooms, roomType } from "@/lib/rooms";
import { Alert, ConfirmAction, DialogActions, Field, inputClass } from "./ui";

export const promoterLabel = user => user.promoterDisplayName || user.displayName || user.email || user.id;

// The promoters a locked room stays open to: chips for the chosen ones, a searchable list to add more.
function PromoterPicker({ promoters, selected, disabled, onChange }) {
  const t = useTranslations("RoomSystem");
  const [query, setQuery] = useState("");
  const chosen = promoters.filter(promoter => selected.includes(promoter.id));
  const text = query.trim().toLowerCase();
  const matches = promoters.filter(promoter => [promoterLabel(promoter), promoter.email].join(" ").toLowerCase().includes(text));
  const toggle = id => onChange(selected.includes(id) ? selected.filter(entry => entry !== id) : [...selected, id]);

  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <span className="text-xs font-bold uppercase tracking-widest text-slate-500">{t("reservedPromoters")}</span>
      <span className="text-xs text-slate-500">{t("reservedPromotersHint")}</span>
      {!!chosen.length && (
        <ul aria-label={t("reservedPromoters")} className="flex flex-wrap gap-2">
          {chosen.map(promoter => (
            <li key={promoter.id} className="inline-flex h-8 items-center gap-1 rounded-full bg-pink-50 pl-3 pr-1 text-xs font-bold text-salsa-pink">
              {promoterLabel(promoter)}
              <button type="button" disabled={disabled} aria-label={t("removePromoter", { name: promoterLabel(promoter) })} onClick={() => toggle(promoter.id)}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full hover:bg-pink-100 disabled:cursor-not-allowed">
                <X size={12} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {promoters.length ? (
        <>
          <div className="relative">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input aria-label={t("searchPromoters")} placeholder={t("searchPromoters")} className={`${inputClass} pl-10`} value={query} onChange={event => setQuery(event.target.value)} />
          </div>
          <ul className="flex max-h-48 flex-col overflow-y-auto rounded-xl border border-gray-200 p-1">
            {matches.map(promoter => (
              <li key={promoter.id}>
                <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 hover:bg-salsa-white">
                  <input type="checkbox" checked={selected.includes(promoter.id)} onChange={() => toggle(promoter.id)} className="h-4 w-4 shrink-0 cursor-pointer accent-salsa-pink" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-900">{promoterLabel(promoter)}</span>
                    {promoter.email && <span className="block truncate text-xs text-slate-500">{promoter.email}</span>}
                  </span>
                </label>
              </li>
            ))}
            {!matches.length && <li className="px-3 py-2 text-xs text-slate-400">{t("noPromotersMatch")}</li>}
          </ul>
        </>
      ) : <p className="text-xs text-slate-400">{t("noPromoters")}</p>}
    </div>
  );
}

// Create or edit a room. Blocking and deleting live here too, so each table row needs one button.
export default function RoomEditor({ hotelId, hotelName, room, defaultRate, users = [], busy, error, onSave, onDelete, onClose }) {
  const t = useTranslations("RoomSystem");
  const promoters = users.filter(user => user.role === "promoter" && canBookRooms(user)).sort((a, b) => promoterLabel(a).localeCompare(promoterLabel(b)));
  const [form, setForm] = useState({
    roomNumber: room?.roomNumber || "",
    capacity: room?.capacity || 2,
    board: room?.board || "none",
    pricePerPersonPerNight: room ? room.rate : defaultRate,
    isBlocked: !!room?.isBlocked,
    // Promoters whose account has since changed role are dropped on save.
    allowedPromoterIds: (room?.allowedPromoterIds || []).filter(id => promoters.some(promoter => promoter.id === id)),
  });
  const used = room?.used || 0;
  const change = key => event => setForm(previous => ({ ...previous, [key]: event.target.type === "checkbox" ? event.target.checked : event.target.value }));

  const submit = event => {
    event.preventDefault();
    const capacity = Number(form.capacity);
    onSave({
      action: room ? "update" : "create", roomId: room?.id, hotelId,
      roomNumber: form.roomNumber, capacity, roomType: roomType({ capacity }), board: form.board,
      pricePerPersonPerNight: Number(form.pricePerPersonPerNight), isBlocked: form.isBlocked,
      allowedPromoterIds: form.isBlocked ? form.allowedPromoterIds : [],
    });
  };

  return (
    <RoomModal title={`${t(room ? "editRoom" : "addRoom")} · ${hotelName}`} busy={busy} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-6">
        {error && <Alert>{error}</Alert>}
        <fieldset disabled={busy} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("roomNumber")}>
            <input className={inputClass} required maxLength={80} value={form.roomNumber} onChange={change("roomNumber")} />
          </Field>
          <Field label={t("capacity")} hint={used ? t("capacityHint", { count: used }) : undefined}>
            <input className={inputClass} type="number" required min={Math.max(1, used)} max="20" value={form.capacity} onChange={change("capacity")} />
          </Field>
          <Field label={t("boardLabel")}>
            <select className={inputClass} value={form.board} onChange={change("board")}>
              {BOARD_OPTIONS.map(value => <option key={value} value={value}>{t(`board.${value}`)}</option>)}
            </select>
          </Field>
          <Field label={t("nightPrice")} hint={t("hotelRateHint")}>
            <input className={inputClass} type="number" required min="0" step="0.01" value={form.pricePerPersonPerNight} onChange={change("pricePerPersonPerNight")} />
          </Field>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-4 sm:col-span-2">
            <input type="checkbox" checked={form.isBlocked} onChange={change("isBlocked")} className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-salsa-pink" />
            <span className="flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-widest text-slate-900">{t("blockRoom")}</span>
              <span className="text-xs text-slate-500">{t("blockHint")}</span>
            </span>
          </label>
          {form.isBlocked && (
            <PromoterPicker promoters={promoters} selected={form.allowedPromoterIds} disabled={busy}
              onChange={allowedPromoterIds => setForm(previous => ({ ...previous, allowedPromoterIds }))} />
          )}
        </fieldset>
        <DialogActions start={room && (
          <div className="flex flex-col items-start gap-1">
            <ConfirmAction icon={Trash2} label={t("deleteRoom")} question={t("deleteRoomConfirm", { number: room.roomNumber })} confirmLabel={t("deleteRoom")} disabled={busy || !!used} onConfirm={() => onDelete(room)} />
            {!!used && <span className="text-xs text-slate-500">{t("cannotDelete")}</span>}
          </div>
        )}>
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>{t("cancel")}</Button>
          <Button size="sm" type="submit" isLoading={busy}>{t("saveRoom")}</Button>
        </DialogActions>
      </form>
    </RoomModal>
  );
}
