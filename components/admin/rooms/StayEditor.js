"use client";
import { useState } from "react";
import { BedSingle } from "lucide-react";
import { useTranslations } from "next-intl";
import Button from "@/components/Button";
import RoomModal from "@/components/rooms/RoomModal";
import { hotelLabel } from "@/lib/hotel-report";
import { CONFIRMED_TICKET_STATUSES, STAY_NIGHTS } from "@/lib/rooms";
import { Alert, ConfirmAction, DialogActions, Field, inputClass } from "./ui";

// One dialog for everything about a guest's bed: assign a ticket to a free bed, or for a
// guest already in a room, move them, change their nights or release the bed.
export default function StayEditor({ stay, reports, tickets, busy, error, onSave, onRelease, onClose }) {
  const t = useTranslations("RoomSystem");
  const { room, guest } = stay;
  const managing = stay.mode === "manage";
  const ticket = guest?.ticket;
  const [search, setSearch] = useState("");
  const [ticketId, setTicketId] = useState("");
  const [roomId, setRoomId] = useState(room.id);
  const [days, setDays] = useState(guest?.nights || STAY_NIGHTS);

  const allocated = new Set(reports.flatMap(report => report.rooms.flatMap(entry => entry.guests.flatMap(bed => bed.occupant ? [bed.occupant.ticketId, bed.occupant.id] : []))));
  const query = search.trim().toLowerCase();
  const candidates = managing ? [] : tickets.filter(candidate => candidate.id === ticketId || (
    CONFIRMED_TICKET_STATUSES.includes(candidate.status) && !candidate.roomId && !allocated.has(candidate.id) && !allocated.has(candidate.ticketID) &&
    [candidate.userName, candidate.ticketID].join(" ").toLowerCase().includes(query)
  ));

  const submit = event => {
    event.preventDefault();
    const nights = Number(days);
    if (!managing) return onSave({ action: "assign", ticketId, roomId, days: nights });
    if (roomId !== room.id) return onSave({ action: "assign", ticketId: ticket.id, roomId, sourceRoomId: room.id, days: nights });
    if (nights !== guest.nights) return onSave({ action: "days", ticketId: ticket.id, sourceRoomId: room.id, days: nights });
    onClose();
  };
  const release = () => onRelease(ticket
    ? { action: "evict", ticketId: ticket.id, sourceRoomId: room.id }
    : { action: "evictOrphan", roomId: room.id, occupantId: guest.occupant.id });

  const roomOptions = reports.map(report => (
    <optgroup key={report.hotelId} label={hotelLabel(report.hotelId, t)}>
      {report.rooms.map(option => {
        const current = managing && option.id === room.id;
        const free = option.isBlocked ? 0 : option.vacant;
        const status = current ? t("currentRoom") : option.isBlocked ? t("blocked") : t("availableCount", { available: free, capacity: option.capacity });
        return <option key={option.id} value={option.id} disabled={!current && !free && option.id !== roomId}>{t("roomName", { number: option.roomNumber })} · {status}</option>;
      })}
    </optgroup>
  ));

  return (
    <RoomModal title={managing ? t("manageStay") : t("assignGuestTitle", { number: room.roomNumber })} busy={busy} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-6">
        {error && <Alert>{error}</Alert>}

        {managing && (
          <div className="flex items-start gap-4 rounded-2xl border border-gray-100 p-4">
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-salsa-pink"><BedSingle size={20} /></span>
            <span className="min-w-0">
              <span className="block break-words text-base font-bold uppercase text-slate-900">{guest.name || t("unnamed")}</span>
              <span className="block text-xs text-slate-500">{[t("roomName", { number: room.roomNumber }), guest.code, guest.passType, guest.ambassador].filter(Boolean).join(" · ")}</span>
            </span>
          </div>
        )}
        {managing && !ticket && <Alert tone="warning">{t("legacyOccupant")}</Alert>}

        {(!managing || ticket) && (
          <fieldset disabled={busy} className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_120px]">
            {!managing && (
              <>
                <Field label={t("searchTickets")} className="sm:col-span-2">
                  <input className={inputClass} value={search} onChange={event => setSearch(event.target.value)} />
                </Field>
                <Field label={t("attendee")} className="sm:col-span-2" hint={!candidates.length ? t("noEligibleTickets") : undefined}>
                  <select className={inputClass} required value={ticketId} onChange={event => setTicketId(event.target.value)}>
                    <option value="">{t("selectTicket")}</option>
                    {candidates.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.userName} · {candidate.ticketID}</option>)}
                  </select>
                </Field>
              </>
            )}
            <Field label={t(managing ? "room" : "destinationRoom")}>
              <select className={inputClass} required value={roomId} onChange={event => setRoomId(event.target.value)}>{roomOptions}</select>
            </Field>
            <Field label={t("days")}>
              <input className={inputClass} type="number" min="1" max="14" required value={days} onChange={event => setDays(event.target.value)} />
            </Field>
          </fieldset>
        )}

        <DialogActions start={managing && <ConfirmAction label={t("unassign")} question={t("releaseQuestion")} confirmLabel={t("unassign")} disabled={busy} onConfirm={release} />}>
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>{t("cancel")}</Button>
          {(!managing || ticket) && <Button size="sm" type="submit" disabled={!managing && !ticketId} isLoading={busy}>{t("saveAllocation")}</Button>}
        </DialogActions>
      </form>
    </RoomModal>
  );
}
