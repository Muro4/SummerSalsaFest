"use client";
import { Lock, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import Button from "@/components/Button";
import { euro } from "@/lib/hotel-report";
import { remainingTime } from "@/lib/rooms";

// One row per room. Guests are listed inside the row, so a room reads as one unit;
// free beds collapse into a single line with an "Assign guest" action.

function GuestLine({ guest, now, busy, onManage }) {
  const t = useTranslations("RoomSystem");
  const held = guest.kind === "held";
  const name = guest.name || t("unnamed");
  const details = held
    ? [t("held"), remainingTime(guest.expiresAt, now)]
    : [guest.code, guest.passType, guest.promoter, t("nightsCount", { count: guest.nights })];
  return (
    <li className="flex min-h-10 items-center gap-3">
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${held ? "bg-amber-400" : "bg-emerald-400"}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-bold uppercase text-slate-900" title={name}>
          {name}{!held && <span className="sr-only"> ({t("occupied")})</span>}
        </span>
        <span className={`block truncate text-xs tabular-nums ${held ? "font-bold text-amber-700" : "text-slate-500"}`}>
          {details.filter(Boolean).join(" · ")}
          {!held && guest.roomOnly && <span className="font-bold text-slate-700"> · {t("roomOnly")}</span>}
          {!held && !guest.ticket && !guest.roomOnly && <span className="font-bold text-amber-700"> · {t("noTicket")}</span>}
        </span>
      </span>
      {!held && (
        <Button size="icon" variant="ghost" icon={SlidersHorizontal} disabled={busy} title={t("manageStayFor", { name })} className="hover:bg-pink-50 hover:text-salsa-pink" onClick={() => onManage(guest)} />
      )}
    </li>
  );
}

export default function RoomTable({ rooms, allRooms, hotelName, now, busy, loading, onEdit, onManage, onAssign }) {
  const t = useTranslations("RoomSystem");
  const empty = loading ? t("loading") : allRooms ? t("noRooms") : t("noHotelRooms");
  return (
    <div className="overflow-x-auto">
      <table aria-label={t("hotelTable", { hotel: hotelName })} className="w-full min-w-[720px] border-collapse text-left">
        <thead className="text-xs font-bold uppercase tracking-widest text-slate-500">
          <tr>
            <th scope="col" className="w-48 px-6 py-3 font-bold">{t("room")}</th>
            <th scope="col" className="px-4 py-3 font-bold">{t("guests")}</th>
            <th scope="col" className="w-40 px-4 py-3 text-right font-bold">{t("hotelCost")}</th>
            <th scope="col" className="w-16 px-6 py-3"><span className="sr-only">{t("actions")}</span></th>
          </tr>
        </thead>
        <tbody>
          {rooms.map(room => (
            <tr key={room.id} className="border-t border-gray-100 align-top transition-colors hover:bg-salsa-white/60">
              <th scope="row" className="px-6 py-4 font-normal">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-bebas text-2xl leading-8 tracking-wide text-slate-900">{room.roomNumber}</span>
                  {room.isBlocked && (
                    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-rose-50 px-2 text-xs font-bold text-rose-600">
                      <Lock size={12} aria-hidden="true" /> {t("blocked")}
                    </span>
                  )}
                </span>
                <span className="block text-xs text-slate-500">{t(`types.${room.type}`)} · {t("bedCount", { count: room.capacity })}</span>
                <span className="block text-xs text-slate-500">{t(`board.${room.board}`)}</span>
                {room.isBlocked && (
                  <span className="block text-xs font-bold text-rose-600">
                    {room.allowedPromoters.length ? t("reservedFor", { names: room.allowedPromoters.join(", ") }) : t("lockedForAll")}
                  </span>
                )}
              </th>
              <td className="px-4 py-2">
                <ul className="flex flex-col">
                  {room.guests.map(guest => <GuestLine key={guest.key} guest={guest} now={now} busy={busy} onManage={guest => onManage(room, guest)} />)}
                  {room.vacant > 0 && (
                    <li className="flex min-h-10 items-center gap-3">
                      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full ring-1 ring-inset ring-slate-300" />
                      <span className="flex-1 text-xs font-bold text-slate-400">{t("freeBedsCount", { count: room.vacant })}</span>
                      {/* Locking only keeps promoters out; admins can always fill a free bed. */}
                      <Button size="sm" variant="ghost" icon={Plus} disabled={busy} title={t("assignGuestTo", { number: room.roomNumber })} className="hover:bg-pink-50 hover:text-salsa-pink" onClick={() => onAssign(room)}>
                        {t("assignGuest")}
                      </Button>
                    </li>
                  )}
                </ul>
              </td>
              <td className="px-4 py-4 text-right">
                <span className="block text-xl font-bold leading-8 tabular-nums text-slate-900">{euro(room.total)}</span>
                <span className="block text-xs tabular-nums text-slate-500">{t("rateShort", { price: room.rate.toFixed(2) })}</span>
              </td>
              <td className="px-6 py-4 text-right">
                <Button size="icon" variant="ghost" icon={Pencil} disabled={busy} title={t("editRoomNamed", { number: room.roomNumber })} className="hover:bg-pink-50 hover:text-salsa-pink" onClick={() => onEdit(room)} />
              </td>
            </tr>
          ))}
          {!rooms.length && (
            <tr><td colSpan={4} className="border-t border-gray-100 px-6 py-12 text-center text-xs font-bold uppercase tracking-widest text-slate-400">{empty}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
