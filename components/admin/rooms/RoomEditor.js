"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import Button from "@/components/Button";
import RoomModal from "@/components/rooms/RoomModal";
import { BOARD_OPTIONS } from "@/lib/constants";
import { roomType } from "@/lib/rooms";
import { Alert, ConfirmAction, DialogActions, Field, inputClass } from "./ui";

// Create or edit a room. Blocking and deleting live here too, so each table row needs one button.
export default function RoomEditor({ hotelId, hotelName, room, defaultRate, busy, error, onSave, onDelete, onClose }) {
  const t = useTranslations("RoomSystem");
  const [form, setForm] = useState({
    roomNumber: room?.roomNumber || "",
    capacity: room?.capacity || 2,
    board: room?.board || "none",
    pricePerPersonPerNight: room ? room.rate : defaultRate,
    isBlocked: !!room?.isBlocked,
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
