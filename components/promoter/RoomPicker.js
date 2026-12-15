"use client";
import { Bed, Clock, Lock, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import Button from "@/components/Button";
import RoomModal from "@/components/rooms/RoomModal";
import { BOARD_OPTIONS } from "@/lib/constants";
import { STAY_NIGHTS, promoterStayPrice, byRoomNumber, remainingTime, roomOpenTo, roomState, roomType } from "@/lib/rooms";
import { isAttendeeName } from "@/lib/validation";
import { euro } from "@/lib/passes";

// Bed glyphs: taken (pink tint), this attendee's hold (solid pink), free (dashed mint).
function BedGlyph({ kind }) {
  const styles = {
    taken: "bg-pink-50 text-salsa-pink",
    yours: "bg-salsa-pink text-white",
    free: "border border-dashed border-emerald-300 text-emerald-500",
  };
  const Icon = kind === "free" ? Bed : kind === "yours" ? Clock : UserRound;
  return <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${styles[kind]}`}><Icon size={16} /></span>;
}

// Room choice for one attendee. Prices shown are the promoter price for the whole stay.
// hint replaces the hold explanation (the history tab books the bed directly, without a hold).
export default function RoomPicker({ hotelId, attendee, rooms, now, uid, nights = STAY_NIGHTS, hint, loading, roomsError, error, busy, onRetry, onAssign, onClose }) {
  const t = useTranslations("DraftTab");
  const r = useTranslations("RoomSystem");
  const draftId = String(attendee?.id);
  const named = isAttendeeName(attendee?.name);
  const ownHold = state => state.locks.find(lock => lock.ownerId === uid && lock.draftId === draftId);

  // Locked rooms appear only to the promoters an admin reserved them for.
  const options = rooms
    .map(room => ({ room, state: roomState(room, now, uid) }))
    .filter(({ room, state }) => room.hotelId === hotelId && roomOpenTo(room, uid) && (state.available > 0 || ownHold(state)))
    .sort((a, b) => byRoomNumber(a.room, b.room));

  let body;
  if (roomsError) {
    body = (
      <div role="alert" className="flex flex-col items-center gap-4 py-12 text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-rose-600">{r("loadError")}</p>
        <Button size="sm" onClick={onRetry}>{r("retry")}</Button>
      </div>
    );
  } else if (loading) {
    body = <p className="animate-pulse py-12 text-center text-xs font-bold uppercase tracking-widest text-slate-400">{r("loading")}</p>;
  } else if (!options.length) {
    body = <p className="py-12 text-center text-xs font-bold uppercase tracking-widest text-slate-400">{t("noAvailableRooms")}</p>;
  } else {
    body = (
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {options.map(({ room, state }) => {
          const hold = ownHold(state);
          const others = [...state.occupants, ...state.locks.filter(lock => lock !== hold)];
          const beds = [
            ...others.map(() => "taken"),
            ...(hold ? ["yours"] : []),
            ...Array.from({ length: Math.max(0, room.capacity - state.used) }, () => "free"),
          ];
          const board = BOARD_OPTIONS.includes(room.board) ? room.board : "none";
          return (
            <li key={room.id} className={`flex flex-col gap-4 rounded-2xl border bg-white p-4 transition-colors ${hold ? "border-salsa-pink ring-2 ring-salsa-pink/20" : "border-gray-100 hover:border-pink-200"}`}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-bebas text-3xl leading-8 tracking-wide text-slate-900">{r("roomName", { number: room.roomNumber })}</h3>
                  {room.isBlocked && (
                    <span className="mt-1 inline-flex h-6 items-center gap-1 rounded-full bg-pink-50 px-2 text-xs font-bold text-salsa-pink">
                      <Lock size={12} aria-hidden="true" /> {r("reservedForYou")}
                    </span>
                  )}
                  <p className="text-xs text-slate-500">{r(`types.${roomType(room)}`)} · {r(`board.${board}`)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="block text-xl font-bold leading-8 tabular-nums text-slate-900">{euro(promoterStayPrice(room, nights))}</span>
                  <span className="block text-xs text-slate-500">{t("stayTotal")}</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div aria-hidden="true" className="flex flex-wrap gap-1">{beds.map((kind, index) => <BedGlyph key={index} kind={kind} />)}</div>
                <p className="text-xs font-bold text-slate-700">
                  {r("availableCount", { available: state.available, capacity: room.capacity })}
                  {hold && <span className="text-salsa-pink"> · {r("yourHold")} {remainingTime(hold.expiresAt, now)}</span>}
                </p>
                {!!others.length && <p className="text-xs text-slate-500">{t("roommatesWith", { names: others.map(guest => guest.name || r("unnamed")).join(", ") })}</p>}
              </div>

              <Button size="sm" variant={hold ? "outline" : "primary"} className="mt-auto w-full" disabled={busy || !named} onClick={() => onAssign(room)}>
                {r(hold ? "renewHold" : "assign")}
              </Button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <RoomModal title={t("roomPickerTitle", { hotel: hotelId })} busy={busy} wide onClose={onClose}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-8 max-w-full items-center gap-2 rounded-full bg-pink-50 px-3 text-xs font-bold uppercase text-salsa-pink">
            <UserRound size={16} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{r("assigningFor", { name: attendee?.name || r("unnamed") })}</span>
          </span>
          <span className="text-xs text-slate-500">{hint ?? t("lockHint")}</span>
        </div>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">{error}</p>}
        {!named && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-800">{r("errors.nameRequired")}</p>}
        {body}
      </div>
    </RoomModal>
  );
}
