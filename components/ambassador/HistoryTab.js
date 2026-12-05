"use client";
import { useState } from "react";
import { Search, Ticket, Calendar, CalendarClock, UserPen } from "lucide-react";
import { useTranslations } from "next-intl";
import EditableEmail from "@/components/ambassador/EditableEmail";
import NameChangeDialog from "@/components/ambassador/NameChangeDialog";
import SendTicketButton from "@/components/ambassador/SendTicketButton";
import CustomDropdown from "@/components/CustomDropdown";
import { generateYearOptions } from "@/lib/constants";
import { nameChangeCount, nameChangeFees, nameChangePolicy } from "@/lib/name-change";
import { getNow } from "@/lib/utils";

// Spacing, type and radii in this view follow a 4-point scale:
// spacing 4/8/12/16/24/32, type 12/16/20/24/36, radii 8/12/16/24.

const getPassStyle = (type) => {
   const t = (type || "").toLowerCase();
   if (t.includes("free")) return "bg-yellow-400 text-yellow-900";
   if (t.includes("performers")) return "bg-violet-600 text-white";
   return "bg-salsa-pink text-white";
};

// Tickets created before the room system have no stored accommodationPrice.
const LEGACY_HOTEL_PRICES = { Detelina: 180, "Toro Negro": 130, Kabakum: 150, "ВСУ": 70 };
const hasAccommodation = ticket => !!ticket.accommodation && ticket.accommodation !== "None";
const accommodationPrice = ticket => Number.isFinite(ticket.accommodationPrice) ? ticket.accommodationPrice : (LEGACY_HOTEL_PRICES[ticket.accommodation] || 0);
const euro = value => `€${value.toFixed(2)}`;

const ticketTotals = ticket => {
   const pass = ticket.price || 0;
   const stay = accommodationPrice(ticket);
   const fees = nameChangeFees(ticket);
   const commission = ticket.commission || 0;
   return { pass, stay, fees, commission, final: pass + stay + fees - commission };
};

// Subtle status dot shown on each pass pill.
const STATUS_DOTS = { active: "bg-emerald-400", used: "bg-slate-300", pending: "bg-amber-300" };
const statusOf = ticket => ticket.status === "active" ? "active" : ticket.status === "used" ? "used" : "pending";
const STATUS_LABELS = { active: "statusActive", used: "statusUsed", pending: "statusPending" };

const POLICY_TONES = {
   free: "bg-emerald-50 text-emerald-700 border-emerald-200",
   fee: "bg-amber-50 text-amber-700 border-amber-200",
   closed: "bg-slate-100 text-slate-500 border-slate-200",
};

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

export default function HistoryTab({ paidTickets, setFullScreenTicket, selectedYear, setSelectedYear, onEmailSaved, onTicketUpdated }) {
   const t = useTranslations("HistoryTab");
   const [searchQuery, setSearchQuery] = useState("");
   const [passFilter, setPassFilter] = useState("All");
   const [renaming, setRenaming] = useState(null);
   const now = getNow();

   const yearOptions = [...new Set([...generateYearOptions().map(option => option.value), String(selectedYear), ...paidTickets.map(ticket => String(ticket.festivalYear)).filter(year => /^\d{4}$/.test(year))])]
      .sort((a, b) => Number(b) - Number(a))
      .map(year => ({ label: `SSF ${year}`, value: year, isPill: true, colorClass: "bg-slate-100 text-slate-600" }));

   const translatePassDisplay = (type) => {
      const typeLower = (type || "").toLowerCase();
      if (typeLower.includes("free")) return t("passFree");
      if (typeLower.includes("performers")) return t("passPerformers");
      if (typeLower.includes("full")) return t("passFull");
      return type;
   };

   const search = searchQuery.toLowerCase();
   const filteredHistory = paidTickets.filter(ticket => {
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

   const openRename = (event, ticket) => { event.stopPropagation(); setRenaming(ticket); };
   const canRename = ticket => ticket.status === "active" && nameChangePolicy(ticket.festivalYear, now).allowed;

   const passPill = ticket => {
      const status = statusOf(ticket);
      const label = t(STATUS_LABELS[status]);
      return (
         <span title={label} className={`inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-xs font-bold uppercase tracking-wider shadow-sm ${getPassStyle(ticket.passType)}`}>
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ring-2 ring-white/80 ${STATUS_DOTS[status]}`} />
            {translatePassDisplay(ticket.passType)}
            <span className="sr-only">({label})</span>
         </span>
      );
   };

   const renamedBadge = ticket => {
      const count = nameChangeCount(ticket);
      return count > 0 && (
         <span className="inline-flex h-5 items-center rounded-full bg-amber-50 px-2 text-xs font-bold normal-case text-amber-700">{t("renamedBadge", { count })}</span>
      );
   };

   const accommodationCell = ticket => hasAccommodation(ticket) ? (
      <>
         <span className="block truncate text-xs font-bold uppercase text-slate-700">{ticket.accommodation}</span>
         <span className="mt-1 block text-xs font-medium tabular-nums text-slate-500">{euro(accommodationPrice(ticket))}</span>
      </>
   ) : <span className="text-xs text-slate-300">—</span>;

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
               <div className="relative z-30 w-full sm:w-auto">
                  <CustomDropdown icon={Calendar} value={selectedYear} onChange={setSelectedYear} options={yearOptions} variant="filter" />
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
                  <span className={`inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs font-bold ${POLICY_TONES[yearPolicy.status]}`}>
                     <CalendarClock size={16} aria-hidden="true" />
                     {t(`yearPolicy_${yearPolicy.status}`, { fee: yearPolicy.fee })}
                  </span>
                  <div className="flex items-baseline gap-2">
                     <span className="text-xs font-bold uppercase tracking-widest text-slate-500">{t("registered")}</span>
                     <span className="font-bebas text-4xl leading-10 text-slate-900 tabular-nums">{filteredHistory.length}</span>
                  </div>
               </div>
            </header>

            {/* 2. MONEY: Passes + Accommodation + Name changes − Commission = Amount owed */}
            <dl aria-label={t("summaryLabel")} className="grid grid-cols-2 gap-px border-b border-gray-100 bg-gray-100 lg:grid-cols-5">
               <Stat label={t("sumPasses")} value={euro(totals.pass)} />
               <Stat label={t("sumAccommodation")} value={euro(totals.stay)} caption={t("stayCount", { count: totals.stays })} />
               <Stat label={t("sumNameChanges")} value={euro(totals.fees)} caption={t("nameChangeCount", { count: totals.changes })} />
               <Stat label={t("commission")} value={`−${euro(totals.commission)}`} tone="commission" />
               <Stat label={t("amountOwed")} value={euro(totals.owed)} caption={t("owedFormula")} tone="owed" className="col-span-2 lg:col-span-1" />
            </dl>

            {/* 3. RECORDS — DESKTOP TABLE */}
            <div className="hidden w-full overflow-x-auto xl:block">
               <table className="w-full min-w-[1120px] table-fixed border-separate border-spacing-0 text-left">
                  <thead className="text-xs font-bold uppercase tracking-widest text-slate-500">
                     <tr>
                        <th className="w-12 border-b border-gray-100 py-4 pl-6 pr-2 font-bold">#</th>
                        <th className="border-b border-gray-100 px-4 py-4 font-bold">{t("thName")}</th>
                        <th className="w-56 border-b border-gray-100 px-4 py-4 font-bold">{t("thEmail")}</th>
                        <th className="w-48 border-b border-gray-100 px-4 py-4 text-center font-bold">{t("thPassType")}</th>
                        <th className="w-40 border-b border-gray-100 px-4 py-4 font-bold">{t("thAccomm")}</th>
                        <th className="w-28 border-b border-gray-100 px-4 py-4 text-right font-bold">{t("commission")}</th>
                        <th className="w-32 border-b border-gray-100 px-4 py-4 text-right font-bold">{t("thFinal")}</th>
                        <th className="w-32 border-b border-gray-100 py-4 pl-4 pr-6 text-right font-bold"><span className="sr-only">{t("thActions")}</span></th>
                     </tr>
                  </thead>
                  <tbody className="text-slate-700">
                     {filteredHistory.map((ticket, i) => {
                        const { fees, commission, final } = ticketTotals(ticket);
                        return (
                           <tr key={ticket.id} onClick={() => setFullScreenTicket(ticket)} className="group cursor-pointer transition-colors hover:bg-gray-100">
                              <td className="border-b border-gray-100 py-4 pl-6 pr-2 align-middle text-xs font-bold tabular-nums text-slate-400 group-hover:text-slate-900">{i + 1}</td>

                              <td className="border-b border-gray-100 px-4 py-4 align-middle">
                                 <div className="flex min-w-0 items-center gap-2">
                                    <span title={ticket.userName} className="min-w-0 truncate text-base font-bold uppercase tracking-wide text-slate-900">{ticket.userName}</span>
                                    {canRename(ticket) && (
                                       <button type="button" onClick={event => openRename(event, ticket)} aria-label={t("renameFor", { name: ticket.userName })} title={t("rename")}
                                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors cursor-pointer hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-salsa-pink">
                                          <UserPen size={16} aria-hidden="true" />
                                       </button>
                                    )}
                                 </div>
                                 <div className="mt-1 flex items-center gap-2">
                                    <span className="font-mono text-xs text-slate-400">{ticket.ticketID}</span>
                                    {renamedBadge(ticket)}
                                 </div>
                              </td>

                              <td className="border-b border-gray-100 px-4 py-4 align-middle">
                                 <EditableEmail ticket={ticket} onSaved={onEmailSaved} />
                              </td>

                              <td className="border-b border-gray-100 px-4 py-4 text-center align-middle">
                                 {passPill(ticket)}
                              </td>

                              <td className="border-b border-gray-100 px-4 py-4 align-middle">{accommodationCell(ticket)}</td>

                              <td className="border-b border-gray-100 px-4 py-4 text-right align-middle text-base font-bold tabular-nums text-emerald-600">{euro(commission)}</td>

                              <td className="border-b border-gray-100 px-4 py-4 text-right align-middle">
                                 <span className="block text-xl font-bold tabular-nums text-slate-900">{euro(final)}</span>
                                 {fees > 0 && <span className="mt-1 block text-xs font-medium text-amber-700">{t("inclFee", { amount: euro(fees) })}</span>}
                              </td>

                              <td className="border-b border-gray-100 py-4 pl-4 pr-6 text-right align-middle">
                                 <SendTicketButton roster={{ ...ticket, email: ticket.guestEmail ?? ticket.email }} />
                              </td>
                           </tr>
                        );
                     })}
                     {filteredHistory.length === 0 && <tr><td colSpan="8" className="border-b border-gray-100 p-12 text-center text-xs font-bold uppercase tracking-widest text-slate-400">{t("noPaidFound")}</td></tr>}
                  </tbody>
               </table>
            </div>

            {/* 3. RECORDS — MOBILE & TABLET CARDS */}
            <div className="flex flex-col gap-4 bg-slate-50 p-4 sm:p-6 xl:hidden">
               {filteredHistory.map((ticket, i) => {
                  const { fees, commission, final } = ticketTotals(ticket);
                  return (
                     <div key={ticket.id} onClick={() => setFullScreenTicket(ticket)} className="flex cursor-pointer flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition-colors hover:bg-gray-50 sm:p-6">

                        <div className="flex items-start justify-between gap-4">
                           <div className="min-w-0">
                              <span className="block truncate text-base font-bold uppercase tracking-wide text-slate-900">{ticket.userName}</span>
                              <div className="mt-1 flex flex-wrap items-center gap-2">
                                 <span className="font-mono text-xs text-slate-400">{i + 1}. {ticket.ticketID}</span>
                                 {renamedBadge(ticket)}
                              </div>
                           </div>
                           <div className="shrink-0 text-right">
                              <span className="block text-xs font-bold uppercase tracking-widest text-slate-500">{t("thFinal")}</span>
                              <span className="block text-2xl font-bold tabular-nums text-slate-900">{euro(final)}</span>
                              {fees > 0 && <span className="block text-xs font-medium text-amber-700">{t("inclFee", { amount: euro(fees) })}</span>}
                           </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4">
                           {passPill(ticket)}
                           <div className="min-w-0">{accommodationCell(ticket)}</div>
                           <div className="ml-auto text-right">
                              <span className="block text-xs font-bold uppercase tracking-widest text-slate-400">{t("commission")}</span>
                              <span className="block text-base font-bold tabular-nums text-emerald-600">{euro(commission)}</span>
                           </div>
                        </div>

                        <div className="min-w-0">
                           <span className="block text-xs font-bold uppercase tracking-widest text-slate-400">{t("thEmail")}</span>
                           <EditableEmail ticket={ticket} onSaved={onEmailSaved} />
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-4">
                           {canRename(ticket) ? (
                              <button type="button" onClick={event => openRename(event, ticket)} aria-label={t("renameFor", { name: ticket.userName })}
                                 className="inline-flex h-8 items-center gap-2 rounded-xl px-3 text-xs font-bold uppercase tracking-widest text-slate-500 transition-colors cursor-pointer hover:bg-gray-100 hover:text-slate-900">
                                 <UserPen size={16} aria-hidden="true" /> {t("rename")}
                              </button>
                           ) : <span />}
                           <SendTicketButton roster={{ ...ticket, email: ticket.guestEmail ?? ticket.email }} />
                        </div>
                     </div>
                  );
               })}
               {filteredHistory.length === 0 && (
                  <div className="rounded-2xl border border-gray-100 bg-white p-8 text-center text-xs font-bold uppercase tracking-widest text-slate-400">{t("noPaidMobile")}</div>
               )}
            </div>
         </div>

         {renaming && <NameChangeDialog ticket={renaming} onClose={() => setRenaming(null)} onSaved={onTicketUpdated} />}
      </div>
   );
}
