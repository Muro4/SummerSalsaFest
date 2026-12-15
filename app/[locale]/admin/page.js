"use client";
import { useEffect, useState, useMemo, useRef } from "react";
import { auth, db } from "@/lib/firebase";
import { collection, doc, getDoc, onSnapshot, query, where } from "firebase/firestore";
import { devClock, getActiveFestivalYear } from "@/lib/utils";
import { roomRequest } from "@/lib/room-client";
import { generateYearOptions } from "@/lib/constants";
import CustomDropdown from "@/components/CustomDropdown";
import { useRouter } from "@/routing";
import Navbar from "@/components/Navbar";
import { usePopup } from "@/components/PopupProvider";
import Button from "@/components/Button";
import { useTranslations, useLocale } from 'next-intl';
import dynamic from 'next/dynamic';
import { BarChart3, Ticket, UserCog, Mail, Undo2, Redo2, Save, Loader2, Settings2, Image as ImageIcon, RefreshCw, Building, Calendar, PanelLeftOpen, PanelLeftClose } from "lucide-react";

const AnalyticsTab = dynamic(() => import("@/components/admin/AnalyticsTab"), {
   loading: () => <div className="flex justify-center p-20"><Loader2 className="animate-spin text-salsa-pink" size={32} /></div>
});
const InboxManager = dynamic(() => import("@/components/admin/InboxManager"), {
   loading: () => <div className="flex justify-center p-20"><Loader2 className="animate-spin text-salsa-pink" size={32} /></div>
});
const TicketsTab = dynamic(() => import("@/components/admin/TicketsTab"), {
   loading: () => <div className="flex justify-center p-20"><Loader2 className="animate-spin text-salsa-pink" size={32} /></div>
});
const UsersTab = dynamic(() => import("@/components/admin/UsersTab"), {
   loading: () => <div className="flex justify-center p-20"><Loader2 className="animate-spin text-salsa-pink" size={32} /></div>
});
const RoomsTab = dynamic(() => import("@/components/admin/RoomsTab"), {
   loading: () => <div className="flex justify-center p-20"><Loader2 className="animate-spin text-salsa-pink" size={32} /></div>
});
const ArtistsTab = dynamic(() => import("@/components/admin/ArtistsTab"), {
   loading: () => <div className="flex justify-center p-20"><Loader2 className="animate-spin text-salsa-pink" size={32} /></div>
});
const DevTab = dynamic(() => import("@/components/admin/DevTab"), {
   loading: () => <div className="flex justify-center p-20"><Loader2 className="animate-spin text-salsa-pink" size={32} /></div>
});

export default function AdminDashboard() {
   const t = useTranslations('AdminDashboard');
   const locale = useLocale();
   const router = useRouter();
   const { showPopup } = usePopup();

   // --- PERSISTENT TAB LOGIC ---
   const [activeTab, setActiveTab] = useState(() => {
      if (typeof window !== "undefined") {
         return localStorage.getItem("admin_active_tab") || "analytics";
      }
      return "analytics";
   });

   useEffect(() => {
      localStorage.setItem("admin_active_tab", activeTab);
      // Phones: keep the chosen tab in view in the swipe row.
      if (window.matchMedia("(max-width: 767px)").matches) {
         document.querySelector(`[data-admin-tab="${activeTab}"]`)?.scrollIntoView({ block: "nearest", inline: "center" });
      }
   }, [activeTab]);

   // --- NAVIGATION RAIL ---
   // Icons only until hovered or focused; then it widens and the content makes room.
   // "Keep open" pins it open and is remembered.
   const [navPinned, setNavPinned] = useState(() => typeof window !== "undefined" && localStorage.getItem("admin_nav_pinned") === "1");
   const [navPeek, setNavPeek] = useState(false);
   const peekTimer = useRef(null);
   const navOpen = navPinned || navPeek;
   const peek = (open) => {
      clearTimeout(peekTimer.current);
      // a short wait so sweeping the mouse past the rail does not open it
      peekTimer.current = setTimeout(() => setNavPeek(open), open ? 120 : 180);
   };
   const togglePin = () => setNavPinned(pinned => {
      localStorage.setItem("admin_nav_pinned", pinned ? "0" : "1");
      if (pinned) setNavPeek(false);
      return !pinned;
   });
   useEffect(() => () => clearTimeout(peekTimer.current), []);

   const [data, setData] = useState({ users: [], tickets: [], requests: [] });
   const [loading, setLoading] = useState(true);
   const [isAdmin, setIsAdmin] = useState(false);
   const [saving, setSaving] = useState(false);
   const [isRefreshing, setIsRefreshing] = useState(false);

   const [unreadInboxCount, setUnreadInboxCount] = useState(0);

   const [history, setHistory] = useState([{}]);
   const [historyIndex, setHistoryIndex] = useState(0);

   const hasActionBar = ['tickets', 'users'].includes(activeTab);

   // Tickets are loaded one festival at a time. Rooms always belong to the coming festival.
   const activeYear = getActiveFestivalYear();
   const [selectedYear, setSelectedYear] = useState(String(activeYear));
   const ticketYear = activeTab === 'rooms' ? activeYear : Number(selectedYear);
   const showsYear = ['analytics', 'tickets'].includes(activeTab);

   // --- INITIAL LISTENER SETUP ---
   useEffect(() => {
      let unsubUsers = () => { }; let unsubMessages = () => { }; let unsubRequests = () => { };

      const unsubAuth = auth.onAuthStateChanged(async (user) => {
         if (user) {
            const myDoc = await getDoc(doc(db, "users", user.uid));
            if (myDoc.exists() && myDoc.data().role === "superadmin") {
               setIsAdmin(true);

               unsubUsers = onSnapshot(collection(db, "users"), (uS) => setData(prev => ({ ...prev, users: uS.docs.map(d => ({ id: d.id, ...d.data() })) })));
               unsubRequests = onSnapshot(collection(db, "promoter_requests"), (rS) => setData(prev => ({ ...prev, requests: rS.docs.map(d => ({ id: d.id, ...d.data() })) })));

               const unreadQuery = query(collection(db, "contact_messages"), where("status", "==", "unread"));
               unsubMessages = onSnapshot(unreadQuery, (mS) => setUnreadInboxCount(mS.docs.length));

            } else { router.push("/"); }
         } else { unsubUsers(); unsubMessages(); unsubRequests(); setIsAdmin(false); router.push("/login"); }
      });
      return () => { unsubAuth(); unsubUsers(); unsubMessages(); unsubRequests(); };
   }, [router]);

   useEffect(() => {
      if (!isAdmin) return;
      const yearTickets = query(collection(db, "tickets"), where("festivalYear", "==", ticketYear));
      return onSnapshot(yearTickets, (tS) => { setData(prev => ({ ...prev, tickets: tS.docs.map(d => ({ id: d.id, ...d.data() })) })); setLoading(false); });
   }, [isAdmin, ticketYear]);

   // --- BROWSER REFRESH PROTECTOR ---
   useEffect(() => {
      const handleBeforeUnload = (e) => { if (historyIndex > 0) { e.preventDefault(); e.returnValue = ''; } };
      const handleLinkClick = (e) => {
      if (historyIndex === 0) return;
      const anchor = e.target.closest('a');
      if (anchor && anchor.href) {
         const targetPath = new URL(anchor.href).pathname;
         if (targetPath && targetPath !== window.location.pathname) {
            e.preventDefault(); e.stopPropagation();

            // НОВ КОД: Изчистваме езика от пътя, защото router.push ще го добави автоматично
            let cleanPath = targetPath;
            if (cleanPath.startsWith(`/${locale}/`)) {
               cleanPath = cleanPath.replace(`/${locale}`, '');
            } else if (cleanPath === `/${locale}`) {
               cleanPath = '/';
            }

            showPopup({
               type: "info",
               title: t('popupUnsavedTitle'),
               message: t('popupUnsavedMsg'),
               confirmText: t('btnLeave'),
               cancelText: t('btnStay'),
               onConfirm: () => {
                 setHistory([{}]);
                 setHistoryIndex(0);
                 router.push(cleanPath); // Подаваме ИЗЧИСТЕНИЯ път
               }
            });
         }
      }
   };
      window.addEventListener('beforeunload', handleBeforeUnload);
      document.addEventListener('click', handleLinkClick, { capture: true });
      return () => { window.removeEventListener('beforeunload', handleBeforeUnload); document.removeEventListener('click', handleLinkClick, { capture: true }); };
   }, [historyIndex, router, showPopup, t, locale]);

   const handleStageChange = (collection, id, updates) => {
      const newStaged = { ...history[historyIndex], [`${collection}_${id}`]: { ...(history[historyIndex][`${collection}_${id}`] || {}), ...updates, _meta: { collection, id } } };
      const newHistory = history.slice(0, historyIndex + 1);
      newHistory.push(newStaged); setHistory(newHistory); setHistoryIndex(newHistory.length - 1);
   };

   const handleResetTable = () => {
      const executeReset = () => {
         setHistory([{}]);
         setHistoryIndex(0);
         setIsRefreshing(true);
         setTimeout(() => setIsRefreshing(false), 600);
      };

      if (historyIndex > 0) {
         showPopup({
            type: "info",
            title: t('resetTitle'),
            message: t('resetMsg'),
            confirmText: t('btnReset'),
            cancelText: t('btnCancel'),
            onConfirm: executeReset
         });
      } else {
         executeReset();
      }
   };

   const handleSaveChanges = async () => {
      if (!history[historyIndex] || Object.keys(history[historyIndex]).length === 0) return;
      setSaving(true);
      try {
         // The server checks every edit, applies them together (or none) and records each in the audit log.
         // Only the choices travel: the server recomputes prices and commissions itself.
         const changes = Object.values(history[historyIndex]).map(({ _meta, _deleted, role, accommodationAccess, status, passType }) => {
            if (_meta.collection === "users") {
               const change = { collection: "users", id: _meta.id, ...(role !== undefined && { role }), ...(accommodationAccess !== undefined && { accommodationAccess }) };
               return Object.keys(change).length > 2 ? change : null;
            }
            if (_deleted) return { collection: "tickets", id: _meta.id, deleted: true };
            const change = { collection: "tickets", id: _meta.id, ...(status !== undefined && { status }), ...(passType !== undefined && { passType }) };
            return Object.keys(change).length > 2 ? change : null;
         }).filter(Boolean);
         if (changes.length) await roomRequest("/api/admin/changes", { changes, ...devClock() });
         setHistory([{}]); setHistoryIndex(0); showPopup({ type: "success", title: t('popupSaveTitle'), message: t('popupSaveMsg'), confirmText: t('btnDone') });
      } catch (err) {
         console.error(err); showPopup({ type: "error", title: t('popupErrTitle'), message: t('popupErrMsg') });
      } finally { setSaving(false); }
   };


   const effectiveTickets = useMemo(() => {
      return data.tickets.map(ticket => history[historyIndex]?.[`tickets_${ticket.id}`] ? { ...ticket, ...history[historyIndex][`tickets_${ticket.id}`] } : ticket).filter(ticket => !ticket._deleted);
   }, [data.tickets, history, historyIndex]);

   const effectiveUsers = useMemo(() => {
      return data.users.map(u => history[historyIndex]?.[`users_${u.id}`] ? { ...u, ...history[historyIndex][`users_${u.id}`] } : u);
   }, [data.users, history, historyIndex]);

   const pendingRequestsCount = useMemo(() => data.requests.filter(r => (r.status || 'pending') === 'pending').length, [data.requests]);
   const totalInboxNotifications = unreadInboxCount + pendingRequestsCount;

   const adminTabs = [
      { id: 'analytics', group: 'overview', label: t('tabAnalytics'), icon: BarChart3 },
      { id: 'inbox', group: 'overview', label: t('tabInbox'), icon: Mail, badge: totalInboxNotifications },
      { id: 'tickets', group: 'festival', label: t('tabTickets'), icon: Ticket },
      { id: 'rooms', group: 'festival', label: t('tabRooms'), icon: Building },
      { id: 'users', group: 'festival', label: t('tabUsers'), icon: UserCog },
      { id: 'artists', group: 'festival', label: t('tabArtists'), icon: ImageIcon },
      { id: 'dev', group: 'system', label: t('tabDev'), icon: Settings2 }
   ];
   const navGroups = [
      { id: 'overview', label: t('navOverview') },
      { id: 'festival', label: t('navFestival') },
      { id: 'system', label: t('navSystem') },
   ];

   const activeLabel = adminTabs.find(tab => tab.id === activeTab)?.label;

   const yearPicker = showsYear && <CustomDropdown icon={Calendar} value={selectedYear} onChange={setSelectedYear} options={generateYearOptions()} variant="filter" />;

   if (!isAdmin || loading) return <div className="min-h-screen flex items-center justify-center bg-salsa-white"><Loader2 className="animate-spin text-salsa-pink" size={48} /></div>;

   return (

      <main className="min-h-screen bg-salsa-white font-montserrat pt-28 md:pt-32 pb-20 select-none flex flex-col">
         <Navbar />

         <div className="flex-1 w-full px-4 md:px-8 flex flex-col md:flex-row gap-6 md:gap-8 items-start relative z-20">

            {/* NAVIGATION: an icon rail; it widens on hover/focus (or when pinned) and the content makes room */}
            <aside
               onMouseEnter={() => peek(true)}
               onMouseLeave={() => peek(false)}
               onFocus={() => peek(true)}
               onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) peek(false); }}
               className={`w-full shrink-0 z-30 md:sticky md:top-32 md:self-start md:transition-[width] md:duration-300 md:ease-out-soft ${navOpen ? "md:w-60" : "md:w-[72px]"}`}
            >
               <nav
                  aria-label={t('panelTitle')}
                  className="-mx-4 px-4 md:mx-0 md:p-3 flex md:flex-col gap-2 md:gap-0 overflow-x-auto md:overflow-x-hidden md:overflow-y-auto scrollbar-none
                     md:h-[calc(100dvh-10rem)] md:max-h-[44rem] md:rounded-3xl md:bg-white md:ring-1 md:ring-slate-900/5 md:shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)]"
               >
                  {navGroups.map((group, groupIndex) => (
                     <div key={group.id} role="group" aria-label={group.label} className="flex md:flex-col gap-2 md:gap-1 shrink-0">
                        {/* section heading when open, a short rule when closed */}
                        <div aria-hidden="true" className={`hidden md:flex relative h-8 shrink-0 items-center ${groupIndex > 0 ? "mt-3" : ""}`}>
                           <span className={`absolute left-3.5 h-px w-5 bg-slate-200 transition-opacity duration-200 ${navOpen || groupIndex === 0 ? "opacity-0" : "opacity-100"}`} />
                           <span className={`absolute left-3 whitespace-nowrap text-[10px] font-bold uppercase tracking-widest text-slate-400 md:transition-opacity md:duration-200 ${navOpen ? "md:opacity-100 md:delay-75" : "md:opacity-0"}`}>{group.label}</span>
                        </div>

                        {adminTabs.filter(tab => tab.group === group.id).map((tab) => {
                           const isActive = activeTab === tab.id;
                           const Icon = tab.icon;
                           return (
                              <button
                                 key={tab.id}
                                 type="button"
                                 data-admin-tab={tab.id}
                                 onClick={() => setActiveTab(tab.id)}
                                 aria-current={isActive ? "page" : undefined}
                                 className={`relative shrink-0 flex items-center h-11 md:h-12 md:w-full pr-4 md:pr-0 rounded-2xl text-xs font-bold uppercase tracking-widest whitespace-nowrap transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${isActive
                                    ? "bg-slate-900 text-white"
                                    : "bg-white md:bg-transparent text-slate-500 ring-1 ring-slate-200 md:ring-0 hover:bg-slate-100 hover:text-slate-900"
                                    }`}
                              >
                                 {/* the icon sits in a fixed square, so it stays centred in the closed rail */}
                                 <span className="relative grid w-11 h-11 md:w-12 md:h-12 shrink-0 place-items-center">
                                    <Icon size={20} aria-hidden="true" className={isActive ? "text-white" : "text-slate-400"} />
                                    {tab.badge > 0 && (
                                       <span className="absolute top-1.5 right-1 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-amber-400 text-[10px] font-black leading-none text-slate-900 ring-2 ring-white">
                                          {tab.badge}
                                       </span>
                                    )}
                                 </span>
                                 <span className={`md:transition-opacity md:duration-200 ${navOpen ? "md:opacity-100 md:delay-75" : "md:opacity-0"}`}>{tab.label}</span>
                              </button>
                           );
                        })}
                     </div>
                  ))}

                  {/* pin */}
                  <div className="hidden md:block mt-auto pt-3">
                     <button
                        type="button"
                        onClick={togglePin}
                        aria-pressed={navPinned}
                        title={navPinned ? t('navUnpin') : t('navPin')}
                        className="flex items-center h-12 w-full rounded-2xl text-xs font-bold uppercase tracking-widest whitespace-nowrap text-slate-400 transition-colors cursor-pointer hover:bg-slate-100 hover:text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                     >
                        <span className="grid w-12 h-12 shrink-0 place-items-center">
                           {navPinned ? <PanelLeftClose size={20} aria-hidden="true" /> : <PanelLeftOpen size={20} aria-hidden="true" />}
                        </span>
                        <span className={`md:transition-opacity md:duration-200 ${navOpen ? "md:opacity-100 md:delay-75" : "md:opacity-0"}`}>{navPinned ? t('navUnpin') : t('navPin')}</span>
                     </button>
                  </div>
               </nav>
            </aside>

            {/* --- MAIN CONTENT AREA --- */}
            <div className="flex-1 w-full min-w-0 relative z-10 pb-20 md:pb-0 flex flex-col gap-6">

               <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
                  <div>
                     <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{t('panelTitle')}</p>
                     <h1 className="mt-1 font-bebas text-4xl md:text-5xl leading-none tracking-wide uppercase text-slate-900">{activeLabel}</h1>
                  </div>

               {/* EDIT CONTROLS (Passes and Users) */}
               {hasActionBar && (
                  <div className="flex items-center gap-3 md:gap-4 animate-in fade-in duration-300">
                     <div className="flex gap-3">
                        <button type="button" onClick={handleResetTable} disabled={saving} title={t('btnRefresh')} aria-label={t('btnRefresh')} className="h-11 w-12 flex items-center justify-center bg-white border border-gray-200 text-slate-500 rounded-xl hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30 transition-colors shadow-sm cursor-pointer disabled:cursor-not-allowed">
                           <RefreshCw size={14} className={isRefreshing ? "animate-spin text-salsa-pink" : ""} />
                        </button>

                        <button onClick={() => historyIndex > 0 && setHistoryIndex(historyIndex - 1)} disabled={historyIndex <= 0 || saving} title={t('btnUndo')} aria-label={t('btnUndo')} className="hidden md:flex h-11 w-12 items-center justify-center bg-white border border-gray-200 text-slate-500 rounded-xl hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30 transition-colors shadow-sm cursor-pointer disabled:cursor-not-allowed">
                           <Undo2 size={14} />
                        </button>
                        <button onClick={() => historyIndex < history.length - 1 && setHistoryIndex(historyIndex + 1)} disabled={historyIndex >= history.length - 1 || saving} title={t('btnRedo')} aria-label={t('btnRedo')} className="hidden md:flex h-11 w-12 items-center justify-center bg-white border border-gray-200 text-slate-500 rounded-xl hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30 transition-colors shadow-sm cursor-pointer disabled:cursor-not-allowed">
                           <Redo2 size={14} />
                        </button>
                     </div>

                     <div className="hidden md:flex items-center gap-4">
                        <Button variant="secondary" size="md" icon={Save} onClick={handleSaveChanges} disabled={historyIndex === 0 || saving} className="shadow-lg px-8">
                           {saving ? t('btnSaving') : t('btnSave')}
                        </Button>
                        {historyIndex > 0 && (
                           <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest animate-pulse">
                              {t('unsaved')}
                           </span>
                        )}
                     </div>
                  </div>
               )}
               </header>

               {activeTab === 'analytics' && <div className="relative z-30 w-full md:w-max">{yearPicker}</div>}
               {activeTab === 'analytics' && <AnalyticsTab tickets={effectiveTickets} />}
               {activeTab === 'inbox' && <InboxManager requests={data.requests} />}
               {activeTab === 'tickets' && <TicketsTab tickets={effectiveTickets} users={effectiveUsers} onStageChange={handleStageChange} historyStagedData={history[historyIndex]} yearPicker={yearPicker} />}
               {activeTab === 'rooms' && <RoomsTab tickets={data.tickets} users={data.users} />}
               {activeTab === 'users' && <UsersTab users={effectiveUsers} currentUserId={auth.currentUser?.uid} onStageChange={handleStageChange} historyStagedData={history[historyIndex]} />}
               {activeTab === 'artists' && <ArtistsTab />}
               {activeTab === 'dev' && <DevTab />}
            </div>

         </div>

         <div
            className={`md:hidden fixed bottom-0 left-0 w-full bg-white border-t border-gray-200 shadow-[0_-10px_40px_rgba(0,0,0,0.08)] pt-4 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] z-[100] flex items-center justify-between transition-transform duration-500 ease-out ${historyIndex > 0 ? "translate-y-0" : "translate-y-full"
               }`}
         >
            <div className="w-full flex items-center justify-between gap-3">
               <div className="flex items-center gap-2">
                  <button onClick={() => historyIndex > 0 && setHistoryIndex(historyIndex - 1)} disabled={historyIndex <= 0 || saving} className="h-12 w-12 flex items-center justify-center bg-gray-100 text-slate-600 rounded-xl hover:bg-gray-200 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed">
                     <Undo2 size={18} />
                  </button>
                  <button onClick={() => historyIndex < history.length - 1 && setHistoryIndex(historyIndex + 1)} disabled={historyIndex >= history.length - 1 || saving} className="h-12 w-12 flex items-center justify-center bg-gray-100 text-slate-600 rounded-xl hover:bg-gray-200 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed">
                     <Redo2 size={18} />
                  </button>
               </div>

               <button onClick={handleSaveChanges} disabled={historyIndex === 0 || saving} className="bg-slate-900 text-white font-black text-[11px] uppercase tracking-widest h-12 px-6 rounded-xl hover:bg-emerald-500 transition-colors shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 flex-1 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed">
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  {saving ? t('btnSaving') : t('btnSave')}
               </button>
            </div>
         </div>
      </main>
   );
}
