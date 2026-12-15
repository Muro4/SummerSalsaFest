"use client";
import { useRef, useState } from "react";
import { Bed, CalendarClock, ChevronDown, PencilLine, Search, Ticket, UserPen } from "lucide-react";
import { useTranslations } from "next-intl";
import EditableEmail from "@/components/promoter/EditableEmail";
import NameChangeDialog from "@/components/promoter/NameChangeDialog";
import RoomPicker from "@/components/promoter/RoomPicker";
import SendTicketButton from "@/components/promoter/SendTicketButton";
import CustomDropdown from "@/components/CustomDropdown";
import { usePopup } from "@/components/PopupProvider";
import { formatChangeDate, nameChangeCount, nameChangePolicy } from "@/lib/name-change";
import { PASS_TYPES, commissionFor, euro, getPassStyle, passLabel } from "@/lib/passes";
import { roomError, roomRequest } from "@/lib/room-client";
import { HOTELS, STAY_NIGHTS } from "@/lib/rooms";
import { canEditTicket, passPriceAt, ticketEditsOpen } from "@/lib/ticket-edit";
import { accommodationPrice, hasAccommodation, ticketTotals } from "@/lib/ticket-totals";
import useRooms from "@/lib/useRooms";
import { devClock, getActiveFestivalYear, getNow } from "@/lib/utils";

// Spacing, type and radii in this view follow a 4-point scale:
// spacing 4/8/12/16/24/32, type 12/16/20/24/36, radii 8/12/16/24.

// Subtle status dot shown on each pass pill.
const STATUS_DOTS = { active: "bg-emerald-400", used: "bg-slate-300", pending: "bg-amber-300" };
const statusOf = ticket => ticket.status === "active" ? "active" : ticket.status === "used" ? "used" : "pending";
const STATUS_LABELS = { active: "statusActive", used: "statusUsed", pending: "statusPending" };

const POLICY_TONES = {
   free: "bg-emerald-50 text-emerald-700 border-emerald-200",
   fee: "bg-amber-50 text-amber-700 border-amber-200",
   closed: "bg-slate-100 text-slate-500 border-slate-200",
};

// Controls inside a clickable row must not open the ticket.
const stop = event => event.stopPropagation();

function Stat({ label, value, caption, tone = "default", className = "" }) {
   const owed = tone === "owed";
   const valueTone = owed ? "text-salsa-pink" : tone === "commission" ? "text-emerald-600" : "text-slate-900";
   return (
      <div className={`flex flex-col gap-1 p-4 md:p-6 ${owed ? "bg-pink-50" : "bg-white"} ${className}`}>
         <dt className={`text-xs font-bold uppercase tracking-widest ${owed ? "text-salsa-pink" : "text-slate-500"}`}>{label}</dt>
         <dd className={`font-bebas text-2xl leading-8 tracking-wide tabular-nums lg:text-4xl lg:leading-10 ${valueTone}`}>{value}</dd>
         {caption && <dd className="text-xs font-medium text-slate-400">{caption}</dd>}
      </div>
   );
}

// canBook: whether an admin enabled accommodation for this promoter. Without it the tab shows
// nothing about accommodation; only an admin can change stays on their passes.
export default function HistoryTab({ paidTickets, setFullScreenTicket, onEmailSaved, onTicketUpdated, canBook = true }) {
   const t = useTranslations("HistoryTab");
   const r = useTranslations("RoomSystem");
   const { showPopup } = usePopup();
   const { rooms, loading: roomsLoading, error: roomsError, now: roomsNow, retry: retryRooms } = useRooms(canBook);
   const [searchQuery, setSearchQuery] = useState("");
   const [passFilter, setPassFilter] = useState("All");
   const [renaming, setRenaming] = useState(null);
   const [picker, setPicker] = useState(null);
   const [pickerError, setPickerError] = useState("");
   const [savingId, setSavingId] = useState(null);
   const saving = useRef(false);
   const now = getNow();
   // Promoters only work with the current festival; earlier years are not shown.
   const selectedYear = String(getActiveFestivalYear(now));

   // Passes the promoter bought on the website were paid by card and are not owed.
   const registrations = paidTickets.filter(ticket => ticket.promoterId);

   const search = searchQuery.toLowerCase();
   const filteredHistory = registrations.filter(ticket => {
      const matchesYear = String(ticket.festivalYear) === String(selectedYear);
      const matchesSearch = ticket.userName?.toLowerCase().includes(search) || ticket.ticketID?.toLowerCase().includes(search);
      const matchesPass = passFilter === "All" || (ticket.passType || "").toLowerCase() === passFilter.toLowerCase();
      return matchesYear && matchesSearch && matchesPass;
   });

   // Passes + Accommodation + Name-change fees − Commission = Amount owed
   const totals = filteredHistory.reduce((sum, ticket) => {
      const row = ticketTotals(ticket);
      return {
         pass: sum.pass + row.pass,
         stay: sum.stay + row.stay,
         stays: sum.stays + (hasAccommodation(ticket) ? 1 : 0),
         fees: sum.fees + row.fees,
         changes: sum.changes + nameChangeCount(ticket),
         commission: sum.commission + row.commission,
         owed: sum.owed + row.final,
      };
   }, { pass: 0, stay: 0, stays: 0, fees: 0, changes: 0, commission: 0, owed: 0 });

   const yearPolicy = nameChangePolicy(selectedYear, now);
   const editsOpen = ticketEditsOpen(selectedYear, now);

   const openRename = (event, ticket) => { event.stopPropagation(); setRenaming(ticket); };
   const canRename = ticket => ticket.status === "active" && nameChangePolicy(ticket.festivalYear, now).allowed;
   const editable = ticket => canEditTicket(ticket, now);
   const roomOf = ticket => ticket.roomId ? rooms.find(room => room.id === ticket.roomId) : null;

   // Pass type and accommodation changes: the server recomputes prices and commission.
   const save = async (ticket, change) => {
      if (saving.current) return;
      saving.current = true;
      setSavingId(ticket.id);
      setPickerError("");
      try {
         const result = await roomRequest("/api/tickets/edit", { ticketId: ticket.id, ...change, ...devClock(now) });
         onTicketUpdated?.(ticket.id, result.ticket || {});
         setPicker(null);
      } catch (err) {
         const message = roomError(r, err);
         if (change.action === "room" && change.roomId) setPickerError(message);
         else showPopup({ type: "error", title: t("editFailedTitle"), message, confirmText: t("renameDone") });
      } finally {
         saving.current = false;
         setSavingId(null);
      }
   };

   const changePass = (ticket, passType) => {
      if (passType === ticket.passType) return;
      showPopup({
         type: "info", title: t("passChangeTitle"),
         message: t("passChangeMsg", { name: ticket.userName, pass: passLabel(passType, t), price: euro(passPriceAt(passType, now)), commission: euro(commissionFor(passType)) }),
         confirmText: t("confirmChange"), cancelText: t("cancel"),
         onConfirm: () => save(ticket, { action: "passType", passType }),
      });
   };

   const chooseHotel = (ticket, hotelId) => {
      setPickerError("");
      if (hotelId !== "None") { setPicker({ ticketId: ticket.id, hotelId }); return; }
      if (!hasAccommodation(ticket)) return;
      showPopup({
         type: "info", title: t("removeStayTitle"),
         message: t("removeStayMsg", { name: ticket.userName, hotel: ticket.accommodation, price: euro(accommodationPrice(ticket)) }),
         confirmText: t("confirmRemoveStay"), cancelText: t("cancel"),
         onConfirm: () => save(ticket, { action: "room", roomId: null }),
      });
   };

   const passPill = ticket => {
      const status = statusOf(ticket);
      const label = t(STATUS_LABELS[status]);
      return (
         <span title={label} className={`inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-xs font-bold uppercase tracking-wider ${getPassStyle(ticket.passType)}`}>
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOTS[status]}`} />
            {passLabel(ticket.passType, t)}
            <span className="sr-only">({label})</span>
         </span>
      );
   };

   // Editable passes are always active, so the dot is the active one.
   const passControl = ticket => !editable(ticket) ? passPill(ticket) : (
      <div onClick={stop} title={t("statusActive")} className="relative inline-flex">
         <span aria-hidden="true" className={`pointer-events-none absolute left-3.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ${STATUS_DOTS.active}`} />
         <select
            aria-label={t("changePassFor", { name: ticket.userName })} value={ticket.passType} disabled={!!savingId}
            onChange={event => changePass(ticket, event.target.value)}
            className={`h-8 cursor-pointer appearance-none rounded-full pl-8 pr-8 text-xs font-bold uppercase tracking-wider outline-none transition-[filter] hover:brightness-95 focus-visible:brightness-90 disabled:cursor-wait disabled:opacity-50 ${getPassStyle(ticket.passType)}`}
         >
            {PASS_TYPES.map(type => <option key={type} value={type} className="bg-white text-slate-900">{passLabel(type, t)}</option>)}
         </select>
         <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 opacity-70" />
      </div>
   );

   const renamedBadge = ticket => {
      const changes = Array.isArray(ticket.nameChanges) ? ticket.nameChanges : [];
      if (!changes.length) return null;
      const date = formatChangeDate(changes[changes.length - 1]?.changedAt);
      const log = changes.map(change => t("renameEntry", { from: change.from || "—", to: change.to || "—", date: formatChangeDate(change.changedAt, true) || "—" })).join("\n");
      return (
         <span title={log} className="inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2 text-xs font-bold normal-case text-amber-700">
            {t("renamedBadge", { count: changes.length })}
            {date && <span className="font-medium tabular-nums">· {date}</span>}
         </span>
      );
   };

   const accommodationCell = ticket => {
      const stay = hasAccommodation(ticket);
      const room = roomOf(ticket);
      const roomName = room ? r("roomName", { number: room.roomNumber }) : null;
      const price = stay && <span className="block text-center text-xs font-medium leading-4 tabular-nums text-slate-500">{euro(accommodationPrice(ticket))}</span>;

      if (!editable(ticket)) {
         return stay ? (
            <div className="flex flex-col gap-0.5">
               <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-xs font-bold uppercase text-slate-700">{ticket.accommodation}</span>
                  {roomName && <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-slate-500"><Bed size={14} aria-hidden="true" />{roomName}</span>}
               </span>
               {price}
            </div>
         ) : <span className="text-xs text-slate-300">—</span>;
      }

      // Without a stay the control shrinks to a quiet "+ Accommodation" pill; it grows into the full picker once a hotel is chosen.
      const hotels = stay && !HOTELS.includes(ticket.accommodation) ? [...HOTELS, ticket.accommodation] : HOTELS;
      return (
         <div onClick={stop} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
               <div className={`relative min-w-0 ${stay ? "flex-1" : ""}`}>
                  <select
                     aria-label={t("changeStayFor", { name: ticket.userName })} value={stay ? ticket.accommodation : "None"} disabled={!!savingId}
                     onChange={event => chooseHotel(ticket, event.target.value)}
                     className={`h-8 cursor-pointer appearance-none truncate rounded-lg text-xs font-bold uppercase outline-none transition-colors disabled:cursor-wait disabled:opacity-50 ${stay
                        ? "w-full border border-gray-200 bg-white pl-3 pr-7 text-slate-700 hover:border-slate-400 focus:border-slate-900"
                        : "w-36 border border-dashed border-gray-300 bg-transparent pl-3 pr-7 text-slate-400 hover:border-slate-400 hover:text-slate-700 focus:border-slate-900"}`}
                  >
                     <option value="None">{stay ? t("accNone") : t("addStay")}</option>
                     {hotels.map(hotel => <option key={hotel} value={hotel}>{hotel}</option>)}
                  </select>
                  <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
               </div>
               {stay && (
                  <button
                     type="button" disabled={!!savingId} onClick={() => chooseHotel(ticket, ticket.accommodation)}
                     title={r("changeRoom")} aria-label={t("changeRoomFor", { name: ticket.userName, room: room?.roomNumber || "—" })}
                     className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold tabular-nums text-slate-700 transition-colors hover:border-slate-900 focus-visible:outline-2 focus-visible:outline-salsa-pink disabled:cursor-wait disabled:opacity-50"
                  >
                     <Bed size={14} aria-hidden="true" className="shrink-0" />
                     <span>{room?.roomNumber || "—"}</span>
                  </button>
               )}
            </div>
            {price}
         </div>
      );
   };

   // Final price, with what it is made of kept small underneath (commission, name-change fees).
   const amountCell = (ticket, align = "text-right") => {
      const { fees, commission, final } = ticketTotals(ticket);
      return (
         <div className={align}>
            <span className="block text-xl font-bold leading-6 tabular-nums text-slate-900">{euro(final)}</span>
            {commission > 0 && <span className="block text-xs font-medium leading-4 tabular-nums text-emerald-600">{t("commissionDeducted", { amount: euro(commission) })}</span>}
            {fees > 0 && <span className="block text-xs font-medium leading-4 text-amber-700">{t("inclFee", { amount: euro(fees) })}</span>}
         </div>
      );
   };

   const pickerTicket = picker && registrations.find(ticket => ticket.id === picker.ticketId);

   return (
      <div className="relative z-10 flex flex-col gap-6 font-montserrat animate-in fade-in slide-in-from-bottom-4 duration-500">

         {/* FILTERS */}
         <div className="relative z-40 flex w-full flex-col gap-4 xl:flex-row">
            <div className="group relative flex-grow">
               <Search size={16} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-800 transition-colors group-focus-within:text-salsa-pink" />
               <input
                  type="text" maxLength={50} aria-label={t("searchPlaceholder")} placeholder={t("searchPlaceholder")}
                  value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                  className="h-14 w-full rounded-2xl border border-gray-200 bg-white pl-12 pr-4 text-xs font-bold uppercase text-slate-900 shadow-sm outline-none transition-colors focus:border-slate-900"
               />
            </div>
            <div className="flex w-full shrink-0 flex-col gap-4 sm:flex-row xl:w-auto">
               <div className="relative z-40 w-full sm:w-auto">
                  <CustomDropdown
                     value={passFilter} onChange={setPassFilter} icon={Ticket} variant="filter"
                     options={[
                        { label: t("filterAll"), value: "All", isPill: true, colorClass: "bg-slate-100 text-slate-600" },
                        { label: t("passFull"), value: "Full Pass", isPill: true, colorClass: getPassStyle("Full Pass") },
                        { label: t("passPerformers"), value: "Performers Pass", isPill: true, colorClass: getPassStyle("Performers Pass") },
                        { label: t("passFree"), value: "Free Full Pass", isPill: true, colorClass: getPassStyle("Free Full Pass") },
                     ]}
                  />
               </div>
            </div>
         </div>

         <div className="relative z-10 flex flex-col overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm">

            {/* 1. TITLE */}
            <header className="flex flex-col gap-4 border-b border-gray-100 bg-slate-50 p-6 md:flex-row md:items-end md:justify-between md:p-8">
               <div>
                  <h2 className="font-bebas text-4xl leading-10 tracking-wide text-slate-900 uppercase">{t("title")}</h2>
                  <p className="mt-1 text-xs font-bold text-slate-500">{t("subtitle")}</p>
               </div>
               <div className="flex flex-wrap items-center gap-4">
                  <div className="flex flex-wrap gap-2">
                     <span className={`inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs font-bold ${POLICY_TONES[yearPolicy.status]}`}>
                        <CalendarClock size={16} aria-hidden="true" />
                        {t(`yearPolicy_${yearPolicy.status}`, { fee: yearPolicy.fee })}
                     </span>
                     <span className={`inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs font-bold ${POLICY_TONES[editsOpen ? "free" : "closed"]}`}>
                        <PencilLine size={16} aria-hidden="true" />
                        {t(`${editsOpen ? "editPolicyOpen" : "editPolicyClosed"}${canBook ? "" : "NoStay"}`)}
                     </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                     <span className="text-xs font-bold uppercase tracking-widest text-slate-500">{t("registered")}</span>
                     <span className="font-bebas text-4xl leading-10 text-slate-900 tabular-nums">{filteredHistory.length}</span>
                  </div>
               </div>
            </header>

            {/* 2. MONEY: Passes + Accommodation + Name changes − Commission = Amount owed */}
            <dl aria-label={t("summaryLabel")} className={`grid grid-cols-2 gap-px border-b border-gray-100 bg-gray-100 ${canBook ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
               <Stat label={t("sumPasses")} value={euro(totals.pass)} />
               {canBook && <Stat label={t("sumAccommodation")} value={euro(totals.stay)} caption={t("stayCount", { count: totals.stays })} />}
               <Stat label={t("sumNameChanges")} value={euro(totals.fees)} caption={t("nameChangeCount", { count: totals.changes })} />
               <Stat label={t("commission")} value={`−${euro(totals.commission)}`} tone="commission" />
               <Stat label={t("amountOwed")} value={euro(totals.owed)} caption={t(canBook ? "owedFormula" : "owedFormulaNoStay")} tone="owed" className="col-span-2 lg:col-span-1" />
            </dl>

            {/* 3. RECORDS — DESKTOP TABLE */}
            <div className="hidden w-full xl:block">
               <table className="w-full table-fixed border-separate border-spacing-0 text-left">
                  <thead className="text-xs font-bold uppercase tracking-widest text-slate-500">
                     <tr>
                        <th className="w-11 border-b border-gray-100 py-3 pl-5 pr-1 font-bold">#</th>
                        <th className="border-b border-gray-100 px-3 py-3 font-bold">{t("thName")}</th>
                        <th className="w-44 border-b border-gray-100 px-3 py-3 font-bold">{t("thEmail")}</th>
                        <th className="w-48 border-b border-gray-100 px-3 py-3 text-center font-bold">{t("thPassType")}</th>
                        {canBook && <th className="w-52 border-b border-gray-100 px-3 py-3 font-bold">{t("thAccomm")}</th>}
                        <th className="w-36 border-b border-gray-100 px-3 py-3 text-right font-bold">{t("thFinal")}</th>
                        <th className="w-28 border-b border-gray-100 py-3 pl-1 pr-4 text-right font-bold"><span className="sr-only">{t("thActions")}</span></th>
                     </tr>
                  </thead>
                  <tbody className="text-slate-700">
                     {filteredHistory.map((ticket, i) => (
                        <tr key={ticket.id} onClick={() => setFullScreenTicket(ticket)} className="group cursor-pointer transition-colors hover:bg-gray-100">
                           <td className="border-b border-gray-100 py-3 pl-5 pr-1 align-middle text-xs font-bold tabular-nums text-slate-400 group-hover:text-slate-900">{i + 1}</td>

                           <td className="border-b border-gray-100 px-3 py-3 align-middle">
                              <div className="flex min-w-0 items-center gap-1">
                                 <span title={ticket.userName} className="min-w-0 truncate text-sm font-bold uppercase tracking-wide text-slate-900">{ticket.userName}</span>
                                 {canRename(ticket) && (
                                    <button type="button" onClick={event => openRename(event, ticket)} aria-label={t("renameFor", { name: ticket.userName })} title={t("rename")}
                                       className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors cursor-pointer hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-salsa-pink">
                                       <UserPen size={16} aria-hidden="true" />
                                    </button>
                                 )}
                              </div>
                              {renamedBadge(ticket) && <div className="mt-1">{renamedBadge(ticket)}</div>}
                           </td>

                           <td className="border-b border-gray-100 px-3 py-3 align-middle">
                              <EditableEmail ticket={ticket} onSaved={onEmailSaved} />
                           </td>

                           <td className="border-b border-gray-100 px-3 py-3 text-center align-middle">
                              {passControl(ticket)}
                           </td>

                           {canBook && <td className="border-b border-gray-100 px-3 py-3 align-middle">{accommodationCell(ticket)}</td>}

                           <td className="border-b border-gray-100 px-3 py-3 align-middle">{amountCell(ticket)}</td>

                           <td className="border-b border-gray-100 py-3 pl-1 pr-4 text-right align-middle">
                              <SendTicketButton roster={{ ...ticket, email: ticket.guestEmail ?? ticket.email }} />
                           </td>
                        </tr>
                     ))}
                     {filteredHistory.length === 0 && <tr><td colSpan={canBook ? 7 : 6} className="border-b border-gray-100 p-12 text-center text-xs font-bold uppercase tracking-widest text-slate-400">{t("noPaidFound")}</td></tr>}
                  </tbody>
               </table>
            </div>

            {/* 3. RECORDS — MOBILE & TABLET CARDS */}
            <div className="flex flex-col gap-3 bg-slate-50 p-4 sm:p-6 xl:hidden">
               {filteredHistory.map((ticket, i) => (
                  <div key={ticket.id} onClick={() => setFullScreenTicket(ticket)} className="flex cursor-pointer flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition-colors hover:bg-gray-50">

                     <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                           <span className="flex min-w-0 items-baseline gap-2">
                              <span className="text-xs font-bold tabular-nums text-slate-400">{i + 1}.</span>
                              <span className="truncate text-base font-bold uppercase tracking-wide text-slate-900">{ticket.userName}</span>
                           </span>
                           {renamedBadge(ticket) && <div className="mt-1">{renamedBadge(ticket)}</div>}
                        </div>
                        {amountCell(ticket)}
                     </div>

                     <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        {passControl(ticket)}
                        {canBook && <div className="min-w-0 flex-1 basis-48">{accommodationCell(ticket)}</div>}
                     </div>

                     <div className="min-w-0">
                        <EditableEmail ticket={ticket} onSaved={onEmailSaved} />
                     </div>

                     <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
                        {canRename(ticket) ? (
                           <button type="button" onClick={event => openRename(event, ticket)} aria-label={t("renameFor", { name: ticket.userName })}
                              className="inline-flex h-8 items-center gap-2 rounded-xl px-3 text-xs font-bold uppercase tracking-widest text-slate-500 transition-colors cursor-pointer hover:bg-gray-100 hover:text-slate-900">
                              <UserPen size={16} aria-hidden="true" /> {t("rename")}
                           </button>
                        ) : <span />}
                        <SendTicketButton roster={{ ...ticket, email: ticket.guestEmail ?? ticket.email }} />
                     </div>
                  </div>
               ))}
               {filteredHistory.length === 0 && (
                  <div className="rounded-2xl border border-gray-100 bg-white p-8 text-center text-xs font-bold uppercase tracking-widest text-slate-400">{t("noPaidMobile")}</div>
               )}
            </div>
         </div>

         {renaming && <NameChangeDialog ticket={renaming} onClose={() => setRenaming(null)} onSaved={onTicketUpdated} />}

         {pickerTicket && (
            <RoomPicker
               hotelId={picker.hotelId} attendee={{ id: pickerTicket.id, name: pickerTicket.userName }}
               rooms={rooms.filter(room => room.id !== pickerTicket.roomId)} now={roomsNow} uid={pickerTicket.userId}
               nights={pickerTicket.days > 0 ? pickerTicket.days : STAY_NIGHTS} hint={t("moveHint")}
               loading={roomsLoading} roomsError={roomsError} error={pickerError} busy={!!savingId}
               onRetry={retryRooms} onAssign={room => save(pickerTicket, { action: "room", roomId: room.id })}
               onClose={() => { setPicker(null); setPickerError(""); }}
            />
         )}
      </div>
   );
}
