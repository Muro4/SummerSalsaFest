"use client";
import { useState, useMemo, cloneElement, isValidElement } from "react";
import { Search, Filter, Ticket, Users, Trash2, CheckCircle2, AlertTriangle, XCircle, Mail, UserPen, AtSign, CalendarDays } from "lucide-react";
import NameChangeDialog from "@/components/promoter/NameChangeDialog";
import CustomDropdown from "@/components/CustomDropdown";
import { usePopup } from "@/components/PopupProvider";
import { useTranslations } from 'next-intl';
import { passTypeChange } from "@/lib/ticket-edit";
import { getNow } from "@/lib/utils";
import TicketModal from "@/components/TicketModal";
import { getPassStyle, passOptions, euro } from "@/lib/passes";
import { accommodationPrice, hasAccommodation, isPaid, ticketTotals } from "@/lib/ticket-totals";
import { nameChangeCount } from "@/lib/name-change";
import { promoterDisplayNameOf } from "@/lib/promoter-compat";

// A group's money, the same sums the promoter sees in their history (paid passes only):
// passes + accommodation + name-change fees − commission = amount owed.
function GroupSummary({ stats, direct, t, th, className = "", totalAtEnd = false }) {
   const items = [
      { label: th('registered'), value: stats.count, caption: stats.pending > 0 ? t('pendingCount', { count: stats.pending }) : null },
      { label: th('sumPasses'), value: euro(stats.pass) },
      !direct && { label: th('sumAccommodation'), value: euro(stats.stay), caption: th('stayCount', { count: stats.stays }) },
      (stats.fees > 0 || !direct) && { label: th('sumNameChanges'), value: euro(stats.fees), caption: th('nameChangeCount', { count: stats.changes }) },
      !direct && { label: th('commission'), value: `−${euro(stats.commission)}`, tone: "text-emerald-600" },
      { label: direct ? t('lblTotal') : th('amountOwed'), value: euro(stats.owed), strong: true },
   ].filter(Boolean);
   return (
      <dl className={`normal-case ${className}`}>
         {items.map(item => (
            <div key={item.label} className={`flex flex-col ${item.strong && totalAtEnd ? 'ml-auto text-right' : ''}`}>
               <dt className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{item.label}</dt>
               <dd className={`tabular-nums ${item.strong ? 'text-lg font-black text-slate-900' : `text-sm font-bold ${item.tone || 'text-slate-800'}`}`}>{item.value}</dd>
               {item.caption && <dd className="text-[11px] font-medium text-slate-400">{item.caption}</dd>}
            </div>
         ))}
      </dl>
   );
}

// Shared styling helpers for pass types

// Text-based status toggle component
function StatusToggle({ currentStatus, onChange, t }) {
   if (currentStatus === 'pending') {
     return (
       <div className="flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-amber-500 w-[90px] md:w-28">
         <AlertTriangle size={16} className="shrink-0" />
         <span className="truncate">{t('statusPending')}</span>
       </div>
     );
   }
   return (
     <button
       type="button" onClick={() => onChange(currentStatus === 'active' ? 'used' : 'active')}
       className="relative block h-7 w-[90px] md:w-28 overflow-hidden outline-none cursor-pointer hover:opacity-80 active:scale-95 transition-transform rounded-full lg:rounded-none"
     >
       <div className={`absolute inset-0 flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-emerald-500 transition-all duration-300 ease-in-out ${currentStatus === 'active' ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0'}`}>
         <CheckCircle2 size={16} className="shrink-0" />
         <span className="truncate">{t('statusActive')}</span>
       </div>
       <div className={`absolute inset-0 flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-orange-500 transition-all duration-300 ease-in-out ${currentStatus === 'used' ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0'}`}>
         <XCircle size={16} className="shrink-0" />
         <span className="truncate">{t('statusUsed')}</span>
       </div>
     </button>
   );
}

// Tickets arrive already limited to one festival year; yearPicker switches it.
export default function TicketsTab({ tickets = [], users = [], onStageChange, historyStagedData, yearPicker }) {
   const t = useTranslations('AdminTicketsTab');
   const th = useTranslations('HistoryTab');

   const [searchTerm, setSearchTerm] = useState("");
   const [statusFilter, setStatusFilter] = useState("all");
   const [passFilter, setPassFilter] = useState("all");

   const [fullScreenTicket, setFullScreenTicket] = useState(null);
   const [renaming, setRenaming] = useState(null);
   const { showPopup } = usePopup();

   const safeTickets = useMemo(() => Array.isArray(tickets) ? tickets : [], [tickets]);
   const usersById = useMemo(() => new Map(users.map(u => [u.id, u])), [users]);

   // --- SPREADSHEET GROUPING & SORTING LOGIC ---
   const { grouped, flatList } = useMemo(() => {
     // 1. Filter Tickets
     const filtered = safeTickets.filter(ticket => {
        const purchaser = usersById.get(ticket.userId);
        const promoterTag = promoterDisplayNameOf(purchaser);
        const displayStatus = historyStagedData?.[`tickets_${ticket.id}`]?.status || ticket.status;

        const matchesSearch = ticket.userName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                              ticket.ticketID?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                              promoterTag.toLowerCase().includes(searchTerm.toLowerCase()) ||
                              (ticket.guestEmail ?? ticket.email ?? "").toLowerCase().includes(searchTerm.toLowerCase());

        const matchesStatus = statusFilter === "all" || displayStatus === statusFilter;
        const matchesPass = passFilter === "all" || ticket.passType === passFilter;

        return matchesSearch && matchesStatus && matchesPass;
     });

     // 2. Group by Promoter
     const groupsObj = {};
     filtered.forEach(ticket => {
        const purchaser = usersById.get(ticket.userId);
        const promoterTag = promoterDisplayNameOf(purchaser) || "Direct";

        if (!groupsObj[promoterTag]) {
           groupsObj[promoterTag] = {
              name: promoterTag,
              tickets: [],
              stats: { count: 0, pending: 0, pass: 0, stay: 0, stays: 0, fees: 0, changes: 0, commission: 0, owed: 0 }
           };
        }
        groupsObj[promoterTag].tickets.push(ticket);

        // Update Summary Stats: money counts paid passes only, like the promoter's history
        const stats = groupsObj[promoterTag].stats;
        const status = historyStagedData?.[`tickets_${ticket.id}`]?.status || ticket.status;
        stats.count += 1;
        if (!isPaid({ status })) { stats.pending += 1; return; }
        const row = ticketTotals(ticket);
        stats.pass += row.pass;
        stats.stay += row.stay;
        stats.stays += hasAccommodation(ticket) ? 1 : 0;
        stats.fees += row.fees;
        stats.changes += nameChangeCount(ticket);
        stats.commission += row.commission;
        stats.owed += row.final;
     });

     // 3. Sort Groups (Alphabetical, but put "Direct" at the bottom)
     const sortedGroups = Object.values(groupsObj).sort((a, b) => {
        if (a.name === "Direct" && b.name !== "Direct") return 1;
        if (b.name === "Direct" && a.name !== "Direct") return -1;
        return a.name.localeCompare(b.name);
     });

     // 4. Sort Tickets within groups (Chronological: oldest to newest so newest is at the bottom)
     sortedGroups.forEach(g => {
        g.tickets.sort((a, b) => new Date(a.purchaseDate) - new Date(b.purchaseDate));
     });

     // 5. Flatten the list for the modal arrows to work seamlessly
     const flat = sortedGroups.flatMap(g => g.tickets);

     return { grouped: sortedGroups, flatList: flat };
   }, [safeTickets, usersById, historyStagedData, searchTerm, statusFilter, passFilter]);

   const handleSearch = (e) => {
     setSearchTerm(e.target.value);
   };

   // Hotel and stay price on the first line, the promoter's commission under it.
   const hasStayOrCommission = ticket => hasAccommodation(ticket) || (ticket.commission || 0) > 0;
   const stayCell = ticket => hasStayOrCommission(ticket) ? (
      <span className="flex flex-col gap-1 normal-case">
         {hasAccommodation(ticket)
            ? <span className="truncate text-xs font-bold uppercase tracking-wide text-slate-700">{ticket.accommodation} <span className="font-medium tabular-nums text-slate-500">· {euro(accommodationPrice(ticket))}</span></span>
            : <span className="text-xs text-slate-400">{t('lblNoStay')}</span>}
         {(ticket.commission || 0) > 0 && (
            <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-emerald-600">{t('lblCommission')} −{euro(ticket.commission)}</span>
         )}
      </span>
   ) : <span className="text-xs text-slate-300">—</span>;

   const renamedBadge = ticket => {
      const count = nameChangeCount(ticket);
      return count > 0 && (
         <span className="inline-flex h-5 items-center rounded-full bg-amber-50 px-2 text-[11px] font-bold normal-case tracking-normal text-amber-700">{th('renamedBadge', { count })}</span>
      );
   };
   const emailOf = ticket => ticket.guestEmail ?? ticket.email;
   // Admins rename any active pass, free of charge. Saved straight away (not staged); the live list picks it up.
   const canRename = ticket => ticket.status === 'active';
   const renameButton = (ticket, className) => canRename(ticket) && (
      <button type="button" onClick={() => setRenaming(ticket)} aria-label={th('renameFor', { name: ticket.userName })} title={th('rename')}
         className={`inline-flex shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors cursor-pointer hover:text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${className}`}>
         <UserPen size={16} aria-hidden="true" />
      </button>
   );
   const finalCell = ticket => {
      const { fees, final } = ticketTotals(ticket);
      return (
         <>
            <span className="block text-base font-bold tabular-nums text-slate-900">{euro(final)}</span>
            <span className="mt-0.5 block whitespace-nowrap text-[11px] font-medium normal-case tracking-normal tabular-nums text-slate-400">{t('thPrice')} {euro(ticket.price || 0)}</span>
            {fees > 0 && <span className="mt-1 block whitespace-nowrap text-[11px] font-medium normal-case text-amber-700">{th('inclFee', { amount: euro(fees) })}</span>}
         </>
      );
   };

   const confirmDelete = (ticket) => {
      // The rules refuse it too: the room would keep a guest whose ticket no longer exists.
      if (ticket.roomId) {
         showPopup({ type: "info", title: t('delTitle'), message: t('delHasRoomMsg', { name: ticket.userName }), confirmText: t('btnCancel') });
         return;
      }
      showPopup({
         type: "info", title: t('delTitle'), message: t('delMsg', { name: ticket.userName }), confirmText: t('btnDelYes'), cancelText: t('btnCancel'),
         onConfirm: () => onStageChange('tickets', ticket.id, { _deleted: true })
      });
   };

   return (
      // @container: table or cards is decided by the room this tab actually has (the admin menu can be open or closed)
      <div className="@container space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 relative">

         {/* THE MODAL OVERLAY */}
         {fullScreenTicket && (
            <TicketModal
               ticket={fullScreenTicket}
               ticketsList={flatList}
               setTicket={setFullScreenTicket}
               onClose={() => setFullScreenTicket(null)}
            />
         )}

         {/* FILTERS: one quiet toolbar row */}
         <div className="relative z-40 mb-8 flex w-full flex-col gap-3 @[52rem]:flex-row">
            <div className="relative flex-grow">
               <label htmlFor="admin-pass-search" className="sr-only">{t('searchPlaceholder')}</label>
               <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
               <input id="admin-pass-search" type="search" maxLength={50} value={searchTerm} placeholder={t('searchPlaceholder')} onChange={handleSearch}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-base sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none transition-[border-color,box-shadow] focus:border-slate-900 focus:ring-4 focus:ring-slate-900/5" />
            </div>

            <div className="grid grid-cols-2 gap-3 @[32rem]:grid-cols-3 @[52rem]:flex @[52rem]:shrink-0">
               <div className="relative z-40 @[52rem]:w-44">
                  <CustomDropdown
                     icon={Ticket} value={passFilter}
                     onChange={setPassFilter}
                     options={[
                        { label: t('filterAll'), value: 'all', isPill: true, colorClass: 'bg-slate-100 text-slate-600' },
                        ...passOptions(t)
                     ]} variant="toolbar"
                  />
               </div>

               <div className="relative z-30 @[52rem]:w-44">
                  <CustomDropdown
                     icon={Filter} value={statusFilter}
                     onChange={setStatusFilter}
                     options={[
                        { label: t('statusAll'), value: 'all' },
                        { label: t('statusActive'), value: 'active', textColor: 'text-emerald-500' },
                        { label: t('statusUsed'), value: 'used', textColor: 'text-orange-500' },
                        { label: t('statusPending'), value: 'pending', textColor: 'text-amber-500' }
                     ]} variant="toolbar"
                  />
               </div>

               {isValidElement(yearPicker) && (
                  <div className="relative z-20 col-span-2 @[32rem]:col-span-1 @[52rem]:w-36">
                     {cloneElement(yearPicker, { variant: 'toolbar' })}
                  </div>
               )}
            </div>
         </div>

         {/* ============================== */}
         {/* DESKTOP SPREADSHEET TABLE VIEW */}
         {/* ============================== */}
         <div className="hidden @[64rem]:block bg-white rounded-[2rem] border border-gray-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)] relative z-10">
            <div className="w-full">
               <table className="w-full text-left border-separate border-spacing-0 font-montserrat relative">
                  <thead className="bg-white text-[11px] font-bold uppercase text-slate-400 tracking-widest relative z-10">
                     <tr>
                        <th className="px-3 py-5 pl-8 font-bold border-b border-gray-100 rounded-tl-[2rem]">{t('thName')}</th>
                        <th className="px-3 py-5 font-bold w-48 border-b border-gray-100">{t('thPassType')}</th>
                        <th className="px-3 py-5 font-bold text-center w-32 border-b border-gray-100">{t('thStatus')}</th>
                        <th className="px-3 py-5 font-bold w-48 border-b border-gray-100">{t('thStayCommission')}</th>
                        <th className="px-3 py-5 font-bold text-right w-32 border-b border-gray-100">{th('thFinal')}</th>
                        <th className="px-3 py-5 pr-8 text-right font-bold w-28 border-b border-gray-100 rounded-tr-[2rem]">{t('thAction')}</th>
                     </tr>
                  </thead>

                  {grouped.map((group) => (
                     <tbody key={group.name} className="uppercase text-xs group/tbody">

                        {/* THE GROUP HEADER ROW */}
                        <tr className="bg-salsa-pink/5 border-b border-gray-100">
                           <td colSpan="6" className="py-4 pl-8 pr-8 border-y border-salsa-pink/20">
                              <div className="flex items-center gap-x-12 gap-y-3">
                                 <span className="font-bebas text-2xl text-salsa-pink tracking-wide translate-y-0.5">
                                    {group.name === 'Direct' ? t('lblDirect') : group.name}
                                 </span>
                                 <GroupSummary stats={group.stats} direct={group.name === 'Direct'} t={t} th={th} totalAtEnd className="flex flex-1 flex-wrap items-start gap-x-10 gap-y-2" />
                              </div>
                           </td>
                        </tr>

                        {/* THE TICKETS INSIDE THE GROUP */}
                        {group.tickets.map((ticket) => {
                           const purchaser = usersById.get(ticket.userId);
                           const promoterTag = promoterDisplayNameOf(purchaser) || undefined;
                           const displayStatus = historyStagedData?.[`tickets_${ticket.id}`]?.status || ticket.status;

                           return (
                              <tr key={ticket.id} className="hover:bg-slate-50/50 transition-colors group/row">
                                 {/* ATTENDEE: who (name, ID) beside how to reach them and when they bought, when there is room */}
                                 <td className="px-3 py-5 pl-8 align-middle border-b border-gray-50">
                                    <div className="grid gap-x-6 gap-y-2 @[76rem]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] @[76rem]:items-center">
                                       <div className="min-w-0">
                                          <span className="flex min-w-0 items-center gap-1">
                                             <span title={ticket.userName} className="block min-w-0 text-base font-bold font-montserrat text-slate-700 tracking-wide truncate">{ticket.userName}</span>
                                             {renameButton(ticket, 'h-8 w-8 hover:bg-slate-100')}
                                          </span>
                                          <span className="mt-1 flex flex-wrap items-center gap-2">
                                             <span className="font-mono text-xs text-slate-400">{ticket.ticketID}</span>
                                             {renamedBadge(ticket)}
                                          </span>
                                       </div>
                                       <div className="min-w-0 space-y-1.5 text-xs font-medium normal-case tracking-normal text-slate-500">
                                          {emailOf(ticket) && (
                                             <span title={emailOf(ticket)} className="flex min-w-0 items-center gap-2">
                                                <AtSign size={14} aria-hidden="true" className="shrink-0 text-slate-400" />
                                                <span className="truncate">{emailOf(ticket)}</span>
                                             </span>
                                          )}
                                          <span className="flex items-center gap-2 tabular-nums">
                                             <CalendarDays size={14} aria-hidden="true" className="shrink-0 text-slate-400" />
                                             <span className="sr-only">{t('thDate')}: </span>
                                             {new Date(ticket.purchaseDate).toLocaleDateString('en-GB')}
                                          </span>
                                       </div>
                                    </div>
                                 </td>

                                 <td className="px-3 py-5 align-middle border-b border-gray-50">
                                    <CustomDropdown
                                       value={ticket.passType} variant="pill"
                                       onChange={(val) => {
                                          onStageChange('tickets', ticket.id, passTypeChange(ticket, val, displayStatus, getNow()));
                                       }}
                                       options={passOptions(t)}
                                    />
                                 </td>

                                 <td className="px-3 py-5 align-middle border-b border-gray-50">
                                    <div className="flex justify-center">
                                       <StatusToggle currentStatus={displayStatus} onChange={(newStat) => onStageChange('tickets', ticket.id, { status: newStat })} t={t} />
                                    </div>
                                 </td>

                                 <td className="px-3 py-5 align-middle max-w-[13rem] border-b border-gray-50">{stayCell(ticket)}</td>

                                 <td className="px-3 py-5 align-middle text-right border-b border-gray-50">{finalCell(ticket)}</td>

                                 <td className="px-3 py-5 pr-8 align-middle text-right border-b border-gray-50">
                                    <div className="flex justify-end gap-2 h-full items-center">
                                       <button type="button" onClick={() => setFullScreenTicket(ticket)} title={t('btnView')} aria-label={t('btnView')} className="text-gray-400 opacity-40 group-hover/row:opacity-100 hover:!text-salsa-pink hover:bg-pink-50 p-2 rounded-xl transition-all cursor-pointer"><Mail size={18} /></button>
                                       <button type="button" onClick={() => confirmDelete(ticket)} title={t('btnDeletePass')} aria-label={t('btnDeletePass')} className="text-gray-400 opacity-40 group-hover/row:opacity-100 hover:!text-red-500 hover:bg-red-50 p-2 rounded-xl transition-all cursor-pointer"><Trash2 size={18} /></button>
                                    </div>
                                 </td>
                              </tr>
                           )
                        })}
                     </tbody>
                  ))}

                  {grouped.length === 0 && (
                     <tbody>
                        <tr><td colSpan="6" className="p-12 text-center text-slate-400 text-xs font-bold uppercase tracking-widest border-b border-gray-50">{t('emptyMsg')}</td></tr>
                     </tbody>
                  )}
               </table>
            </div>
         </div>

         {/* ============================== */}
         {/* MOBILE GROUPED CARD VIEW */}
         {/* ============================== */}
         <div className="@[64rem]:hidden flex flex-col gap-10 relative z-10 pb-20">
            {grouped.map((group) => (
               <div key={group.name} className="flex flex-col gap-4">

                  {/* MOBILE GROUP HEADER */}
                  <div className="bg-salsa-pink/10 border border-salsa-pink/20 rounded-3xl p-5 flex flex-col gap-3 shadow-sm">
                     <span className="font-bebas text-3xl text-salsa-pink leading-none tracking-wide">
                        {group.name === 'Direct' ? t('lblDirect') : group.name}
                     </span>
                     <GroupSummary stats={group.stats} direct={group.name === 'Direct'} t={t} th={th} className="grid grid-cols-2 @[36rem]:grid-cols-3 @[56rem]:grid-cols-6 gap-x-4 gap-y-3" />
                  </div>

                  {/* MOBILE TICKETS: two per row when there is room */}
                  <div className="grid gap-4 @[44rem]:grid-cols-2">
                  {group.tickets.map((ticket, index) => {
                     const purchaser = usersById.get(ticket.userId);
                     const promoterTag = promoterDisplayNameOf(purchaser) || undefined;
                     const displayStatus = historyStagedData?.[`tickets_${ticket.id}`]?.status || ticket.status;

                     return (
                        <div key={ticket.id} style={{ zIndex: group.tickets.length - index }} className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col gap-3 relative overflow-visible transition-all">
                           <div className="flex flex-wrap justify-between items-start gap-3">
                              <div className="flex-1 min-w-[14rem]">
                                 <span className="block text-lg font-black font-montserrat text-slate-900 uppercase leading-tight tracking-wider break-words">
                                    {ticket.userName}
                                 </span>
                                 <span className="mt-1.5 flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-bold text-slate-500 uppercase tracking-widest font-mono truncate">{t('lblId')}: {ticket.ticketID}</span>
                                    {renamedBadge(ticket)}
                                 </span>
                                 {emailOf(ticket) && <span className="mt-1 block truncate text-xs font-medium text-slate-500">{emailOf(ticket)}</span>}
                              </div>
                              <div className="shrink-0 relative z-20">
                                 <CustomDropdown
                                    value={ticket.passType} variant="pill"
                                    onChange={(val) => {
                                       onStageChange('tickets', ticket.id, passTypeChange(ticket, val, displayStatus, getNow()));
                                    }}
                                    options={passOptions(t)}
                                 />
                              </div>
                           </div>

                           <div className="flex items-center w-full mt-1">
                              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 shrink-0">{t('thGuest')}</span>
                              <div className="flex-grow border-b-2 border-dotted border-gray-200 mx-3 relative top-[1px]"></div>
                              <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-700 shrink-0">
                                 <Users size={12} className="text-slate-400" />
                                 {promoterTag ? promoterTag : <span className="text-slate-300">{t('lblDirect')}</span>}
                              </span>
                           </div>

                           {hasStayOrCommission(ticket) && (
                              <div className="flex items-start w-full">
                                 <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 shrink-0">{t('thStayCommission')}</span>
                                 <div className="flex-grow border-b-2 border-dotted border-gray-200 mx-3 relative top-2"></div>
                                 <span className="min-w-0 text-right">{stayCell(ticket)}</span>
                              </div>
                           )}

                           <div className="flex items-center justify-between pt-4 border-t border-gray-50 mt-auto w-full relative z-10">
                              <div className="flex items-center gap-2">
                                 <button type="button" onClick={() => setFullScreenTicket(ticket)} aria-label={t('btnView')} className="text-slate-400 hover:text-salsa-pink bg-gray-50 hover:bg-pink-50 p-2.5 rounded-xl transition-all cursor-pointer">
                                    <Mail size={16} />
                                 </button>
                                 <button type="button" onClick={() => confirmDelete(ticket)} aria-label={t('btnDeletePass')} className="text-gray-400 hover:text-red-500 bg-gray-50 hover:bg-red-50 p-2.5 rounded-xl transition-all cursor-pointer">
                                    <Trash2 size={16} />
                                 </button>
                                 {renameButton(ticket, 'w-9 h-9 bg-gray-50 hover:bg-slate-100')}
                                 <div className="flex flex-col ml-1">
                                    {finalCell(ticket)}
                                    <span className="text-[10px] font-bold text-slate-400 tracking-widest">{new Date(ticket.purchaseDate).toLocaleDateString('en-GB')}</span>
                                 </div>
                              </div>
                              <div className="flex items-center">
                                 <StatusToggle currentStatus={displayStatus} onChange={(newStat) => onStageChange('tickets', ticket.id, { status: newStat })} t={t} />
                              </div>
                           </div>
                        </div>
                     );
                  })}
                  </div>
               </div>
            ))}

            {grouped.length === 0 && (
               <div className="bg-white rounded-3xl p-10 text-center text-slate-400 text-xs font-bold uppercase tracking-widest border border-gray-100">
                  {t('emptyMsg')}
               </div>
            )}
         </div>

         {renaming && <NameChangeDialog asAdmin ticket={renaming} onClose={() => setRenaming(null)} />}
      </div>
   );
}