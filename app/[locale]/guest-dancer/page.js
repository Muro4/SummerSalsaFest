"use client";
import { useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase";
import { doc, getDoc, collection, query, where, onSnapshot } from "firebase/firestore";
import { useRouter } from "next/navigation"; 
import Navbar from "@/components/Navbar";
import { usePopup } from "@/components/PopupProvider";
import TicketModal from "@/components/TicketModal";
import TabNavigation from "@/components/TabNavigation";
import { Loader2, Info, UserPlus, History, CalendarClock, CircleDollarSign } from "lucide-react";
import { useTranslations } from 'next-intl';
import DraftTab from "@/components/ambassador/DraftTab";
import HistoryTab from "@/components/ambassador/HistoryTab";
import { roomError } from "@/lib/room-client";
import { getActiveFestivalYear } from "@/lib/utils";
import { pricingTable, getPriceAtDate } from "@/lib/pricing";

export default function AmbassadorDashboard() {
   const t = useTranslations('AmbassadorDashboard');
   const roomT = useTranslations('RoomSystem');

   const [activeTab, setActiveTab] = useState("draft");
   const [loading, setLoading] = useState(true);
   const [submitting, setSubmitting] = useState(false);
   const [userData, setUserData] = useState(null);

   const [groupRows, setGroupRows] = useState([]);
   const [paidTickets, setPaidTickets] = useState([]);
   const [selectedYear, setSelectedYear] = useState(() => String(getActiveFestivalYear()));

   const [showInfoModal, setShowInfoModal] = useState(false);
   const [fullScreenTicket, setFullScreenTicket] = useState(null);
   const [fullPassPrice, setFullPassPrice] = useState("...");

   const router = useRouter();
   const { showPopup } = usePopup();

   const dashboardTabs = [
      { id: "draft", label: t('tabDraft'), icon: UserPlus },
      { id: "history", label: t('tabHistory'), icon: History },
   ];

   useEffect(() => {
      setFullPassPrice(getPriceAtDate('Full Pass') + 5);
   }, []);

   useEffect(() => {
      const hasSeenInfo = localStorage.getItem("hasSeenAmbassadorInfo");
      if (!hasSeenInfo) { setShowInfoModal(true); localStorage.setItem("hasSeenAmbassadorInfo", "true"); }

      let unsubTickets = () => { };
      const unsubAuth = auth.onAuthStateChanged(async (user) => {
         if (user) {
            const uDoc = await getDoc(doc(db, "users", user.uid));
            if (uDoc.exists() && (uDoc.data().role === 'ambassador' || uDoc.data().role === 'superadmin')) {
               setUserData(uDoc.data());
               setGroupRows([{ id: crypto.randomUUID(), name: "", type: "Full Pass", accommodation: "None" }]);

               unsubTickets();
               const q = query(collection(db, "tickets"), where("userId", "==", user.uid));
               unsubTickets = onSnapshot(q, (snap) => {
                  setPaidTickets(snap.docs.map(d => ({ ...d.data(), id: d.id })).filter(ticket => ticket.status === "active"));
                  setLoading(false);
               });
            } else { router.push("/"); }
         } else { router.push("/login"); }
      });
      return () => { unsubAuth(); unsubTickets(); };
   }, [router]);

   useEffect(() => {
      if (!fullScreenTicket) return;
      const handleKeyDown = (e) => {
         const currentIndex = paidTickets.findIndex(ticket => ticket.id === fullScreenTicket.id);
         if (e.key === "ArrowRight" && currentIndex < paidTickets.length - 1) setFullScreenTicket(paidTickets[currentIndex + 1]);
         else if (e.key === "ArrowLeft" && currentIndex > 0) setFullScreenTicket(paidTickets[currentIndex - 1]);
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
   }, [fullScreenTicket, paidTickets]);

   const saveRoster = (newRows) => {
      setGroupRows(newRows);
   };

   const activateDrafts = async () => {
      if (submitting) return;
      setSubmitting(true);
      try {
         const ticketsPayload = groupRows.map(person => {
            const commission = person.type === 'Full Pass' ? 10 : (person.type === 'Performers Pass' ? 5 : 0);
            return {
               userName: person.name,
               passType: person.type,
               accommodation: person.accommodation || "None",
               roomId: person.roomId || null,
               draftId: String(person.id),
               attendeeEmail: (person.email || "").trim(),
               commission: commission
            };
         });

         const token = await auth.currentUser.getIdToken();
         const res = await fetch('/api/tickets/create', {
            method: 'POST',
            headers: {
               'Content-Type': 'application/json',
               'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
               isGuest: false,
               isAmbassadorRegistration: true, 
               tickets: ticketsPayload
            })
         });

         const data = await res.json();
         if (!res.ok) throw new Error(data.error || "Failed to generate tickets");

         setPaidTickets(previous => [...new Map([...previous, ...data.tickets].map(ticket => [ticket.id, ticket])).values()]);
         setSelectedYear(String(data.tickets[0].festivalYear));
         setActiveTab("history");
         saveRoster([{ id: crypto.randomUUID(), name: "", type: "Full Pass", accommodation: "None" }]);
         
         showPopup({ 
            type: "success", 
            title: roomT('registrationComplete'),
            message: roomT('registrationSuccess', { count: groupRows.length }),
            confirmText: t('tabHistory'),
            onConfirm: () => setActiveTab("history") 
         });
      } catch (e) {
         showPopup({ type: "error", title: t('errGenTitle'), message: roomError(roomT, e), confirmText: t('btnClose') });
      } finally {
         setSubmitting(false);
      }
   };

   if (loading) return <div className="min-h-screen flex items-center justify-center bg-salsa-white"><Loader2 className="animate-spin text-salsa-pink" size={48} /></div>;

   return (
      <main className="min-h-screen flex flex-col bg-salsa-white font-montserrat select-none">
         <Navbar />

         {/* --- INFO MODAL --- */}
         {showInfoModal && (
            <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
               <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm animate-in fade-in" onClick={() => setShowInfoModal(false)}></div>
               <div className="relative bg-white w-full max-w-lg rounded-[2rem] p-8 md:p-10 shadow-2xl animate-in zoom-in-95 duration-200">
                  <h2 className="font-bebas tracking-wide text-4xl text-slate-900 uppercase mb-2">{t('infoTitle')}</h2>
                  <p className="text-sm text-slate-500 font-medium mb-6">{t('infoDesc')}</p>
                  <div className="space-y-4 mb-8">
                     <div className="flex gap-4 items-start"><div className="w-8 h-8 rounded-full bg-salsa-mint/10 text-salsa-mint flex items-center justify-center font-black shrink-0">1</div><div><span className="font-bold text-slate-900 block text-sm font-montserrat">{t('infoStep1')}</span><span className="text-xs text-slate-500 font-montserrat">{t('infoDesc1')}</span></div></div>
                     <div className="flex gap-4 items-start"><div className="w-8 h-8 rounded-full bg-salsa-mint/10 text-salsa-mint flex items-center justify-center font-black shrink-0">2</div><div><span className="font-bold text-slate-900 block text-sm font-montserrat">{t('infoStep2')}</span><span className="text-xs text-slate-500 font-montserrat">{t('infoDesc2')}</span></div></div>
                     <div className="flex gap-4 items-start"><div className="w-8 h-8 rounded-full bg-salsa-mint/10 text-salsa-mint flex items-center justify-center font-black shrink-0">3</div><div><span className="font-bold text-slate-900 block text-sm font-montserrat">{t('infoStep3')}</span><span className="text-xs text-slate-500 font-montserrat">{t('infoDesc3')}</span></div></div>
                     <div className="flex gap-4 items-start"><div className="w-8 h-8 rounded-full bg-salsa-mint/10 text-salsa-mint flex items-center justify-center font-black shrink-0">4</div><div><span className="font-bold text-slate-900 block text-sm font-montserrat">{t('infoStep4')}</span><span className="text-xs text-slate-500 font-montserrat">{t('infoDesc4')}</span></div></div>
                  </div>
                  <button onClick={() => setShowInfoModal(false)} className="w-full cursor-pointer bg-slate-900 text-white font-black py-4 rounded-xl hover:bg-salsa-pink transition-colors text-xs uppercase tracking-widest font-montserrat">{t('infoGotIt')}</button>
               </div>
            </div>
         )}

         {/* --- FULLSCREEN TICKET MODAL --- */}
         {fullScreenTicket && (
            <TicketModal
               ticket={fullScreenTicket}
               ticketsList={paidTickets}
               setTicket={setFullScreenTicket}
               onClose={() => setFullScreenTicket(null)}
            />
         )}

         {/* --- MAIN DASHBOARD UI --- */}
         <div className="flex-grow max-w-7xl mx-auto px-4 md:px-6 w-full pt-32 pb-40">

            <div className="mb-8 flex flex-col md:flex-row justify-between items-start md:items-end gap-6 relative z-30">
               <div>
                  <div className="flex items-center gap-2 mb-2">
                     <button onClick={() => setShowInfoModal(true)} className="flex items-center gap-1.5 bg-white border border-gray-200 text-slate-500 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-widest hover:bg-gray-50 hover:text-slate-900 transition-colors cursor-pointer shadow-sm"><Info size={14} /> {t('infoGuideBtn')}</button>
                  </div>
                  <h1 className="font-bebas tracking-wide text-6xl md:text-7xl leading-none text-slate-900 uppercase">
                     {userData?.ambassadorDisplayName ? t('dashTitleUser', { name: userData.ambassadorDisplayName }) : t('dashTitleFallback')}
                  </h1>
               </div>
            </div>

            {/* --- INFO CARDS GRID (Pricing, Policies, Commissions) --- */}
            <div className="w-full mb-12 relative z-20 animate-in fade-in slide-in-from-bottom-4 duration-700">
               <div className="flex flex-col gap-6">

                  {/* --- INFO CARDS GRID (Pricing, Policies, Commissions) --- */}
            <div className="w-full mb-12 relative z-20 animate-in fade-in slide-in-from-bottom-4 duration-700">
               <div className="flex flex-col gap-6">
                  
                  {/* TOP ROW: Pricing & Policies */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                     
                     {/* PRICING TABLE CARD (Spans 2 columns) */}
                     <div className="lg:col-span-2 bg-white rounded-[2rem] border border-gray-100 shadow-sm overflow-hidden flex flex-col">
                        <div className="p-6 md:p-8 bg-slate-50/50 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                           <div>
                              <h3 className="font-bebas tracking-wide text-3xl md:text-4xl text-slate-900 uppercase leading-none">{t('pricingTitle')}</h3>
                              <p className="text-xs text-slate-500 font-bold mt-1 uppercase tracking-widest">{t('pricingSubtitle') || 'Current Pass Prices'}</p>
                           </div>
                        </div>
                        <div className="p-6 md:p-8 overflow-x-auto flex-grow flex items-center">
                           <table className="w-full text-center text-sm min-w-[500px]">
                              <thead className="text-slate-400 font-black uppercase tracking-widest text-[10px] sm:text-[11px]">
                                 <tr>
                                    <th className="pb-4 px-2 border-b border-gray-100">Until 31.03</th>
                                    <th className="pb-4 px-2 border-b border-gray-100">Until 31.05</th>
                                    <th className="pb-4 px-2 border-b border-gray-100">Until 29.07</th>
                                    <th className="pb-4 px-2 border-b border-gray-100">On spot</th>
                                    <th className="pb-4 px-2 border-b border-gray-100 text-salsa-pink">Performers Pass</th>
                                 </tr>
                              </thead>
                              <tbody className="text-slate-900 font-bebas tracking-wide text-3xl sm:text-4xl">
                                 <tr>
                                    <td className="pt-6 px-2">{pricingTable['Full Pass'][0] + 5} €</td>
                                    <td className="pt-6 px-2">{pricingTable['Full Pass'][1] + 5} €</td>
                                    <td className="pt-6 px-2">{pricingTable['Full Pass'][2] + 5} €</td>
                                    <td className="pt-6 px-2">150 €</td>
                                    <td className="pt-6 px-2 text-salsa-pink">90 €</td>
                                 </tr>
                              </tbody>
                           </table>
                        </div>
                     </div>

                     {/* POLICIES CARD (Transfer Ownership) */}
                     <div className="lg:col-span-1 bg-white rounded-[2rem] border border-gray-100 p-6 md:p-8 shadow-sm flex flex-col justify-center">
                        <h3 className="font-bebas tracking-wide text-3xl text-slate-900 uppercase leading-none mb-6">{t('policyTitle')}</h3>
                        <ul className="space-y-4 text-xs font-medium text-slate-500">
                           <li className="flex items-start gap-3">
                              <CalendarClock size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                              <span className="leading-snug">{t('transferFree')}</span>
                           </li>
                           <li className="flex items-start gap-3">
                              <CalendarClock size={16} className="text-amber-500 shrink-0 mt-0.5" />
                              <span className="leading-snug">{t('transferFee')}</span>
                           </li>
                           <li className="flex items-start gap-3">
                              <CalendarClock size={16} className="text-rose-500 shrink-0 mt-0.5" />
                              <span className="leading-snug">{t('transferClosed')}</span>
                           </li>
                        </ul>
                     </div>

                  </div>

                  {/* BOTTOM ROW: COMMISSIONS CARD (Horizontal) */}
                  <div className="bg-white rounded-[2rem] border border-gray-100 shadow-sm p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
                     <div className="flex items-center gap-4 shrink-0">
                        <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center shrink-0">
                           <CircleDollarSign size={24} />
                        </div>
                        <div>
                           <h3 className="font-bebas tracking-wide text-3xl text-slate-900 uppercase leading-none mt-1">{t('commissionsTitle') || 'Commissions'}</h3>
                        </div>
                     </div>
                     
                     <div className="flex flex-wrap items-center justify-center md:justify-end gap-6 md:gap-12 w-full">
                        <div className="flex flex-col items-center md:items-end">
                           <span className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-1">Full Pass</span>
                           <span className="font-bebas text-4xl text-emerald-500 leading-none">10 €</span>
                        </div>
                        <div className="hidden md:block w-px h-10 bg-gray-100"></div>
                        <div className="flex flex-col items-center md:items-end">
                           <span className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-1">Performers Pass</span>
                           <span className="font-bebas text-4xl text-emerald-500 leading-none">5 €</span>
                        </div>
                        <div className="hidden md:block w-px h-10 bg-gray-100"></div>
                        <div className="flex flex-col items-center md:items-end">
                           <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-1">Free Pass</span>
                           <span className="font-bebas text-4xl text-slate-300 leading-none">0 €</span>
                        </div>
                     </div>
                  </div>

               </div>
            </div>

               </div>
            </div>

            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-8 gap-6 w-full relative z-20">
               <div className="w-full md:w-[400px]">
                  <TabNavigation
                     tabs={dashboardTabs}
                     activeTab={activeTab}
                     setActiveTab={setActiveTab}
                  />
               </div>
            </div>

            {/* TAB RENDERING */}
            {activeTab === "draft" && <DraftTab groupRows={groupRows} saveRoster={saveRoster} submitGroupToCart={activateDrafts} submitting={submitting} />}
            {activeTab === "history" && <HistoryTab onEmailSaved={(id, email) => setPaidTickets(previous => previous.map(ticket => ticket.id === id ? { ...ticket, guestEmail: email } : ticket))} paidTickets={paidTickets} setFullScreenTicket={setFullScreenTicket} selectedYear={selectedYear} setSelectedYear={setSelectedYear} />}
            
         </div>
      </main>
   );
}