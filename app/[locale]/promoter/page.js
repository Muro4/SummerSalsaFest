"use client";
import { useEffect, useState } from "react";
import { appCheckHeaders, auth, db } from "@/lib/firebase";
import { doc, getDoc, collection, query, where, onSnapshot } from "firebase/firestore";
import { useRouter } from "next/navigation"; 
import Navbar from "@/components/Navbar";
import { usePopup } from "@/components/PopupProvider";
import TicketModal from "@/components/TicketModal";
import TabNavigation from "@/components/TabNavigation";
import { Loader2, Info, UserPlus, History } from "lucide-react";
import { useTranslations } from 'next-intl';
import DraftTab from "@/components/promoter/DraftTab";
import HistoryTab from "@/components/promoter/HistoryTab";
import QuickInfo from "@/components/promoter/QuickInfo";
import { roomError } from "@/lib/room-client";
import { commissionFor } from "@/lib/passes";
import { canBookRooms } from "@/lib/rooms";

export default function PromoterDashboard() {
   const t = useTranslations('PromoterDashboard');
   const roomT = useTranslations('RoomSystem');

   const [activeTab, setActiveTab] = useState("draft");
   const [loading, setLoading] = useState(true);
   const [submitting, setSubmitting] = useState(false);
   const [userData, setUserData] = useState(null);

   const [groupRows, setGroupRows] = useState([]);
   const [paidTickets, setPaidTickets] = useState([]);

   const [showInfoModal, setShowInfoModal] = useState(false);
   const [fullScreenTicket, setFullScreenTicket] = useState(null);

   const router = useRouter();
   // Accommodation is off until an admin enables it for this promoter; the server enforces the same rule.
   const canBook = canBookRooms(userData);
   const { showPopup } = usePopup();

   const dashboardTabs = [
      { id: "draft", label: t('tabDraft'), icon: UserPlus },
      { id: "history", label: t('tabHistory'), icon: History },
   ];

   useEffect(() => {
      const hasSeenInfo = localStorage.getItem("hasSeenPromoterInfo");
      if (!hasSeenInfo) { setShowInfoModal(true); localStorage.setItem("hasSeenPromoterInfo", "true"); }

      let unsubTickets = () => { };
      const unsubAuth = auth.onAuthStateChanged(async (user) => {
         if (user) {
            const uDoc = await getDoc(doc(db, "users", user.uid));
            if (uDoc.exists() && (uDoc.data().role === 'promoter' || uDoc.data().role === 'superadmin')) {
               setUserData(uDoc.data());
               setGroupRows([{ id: crypto.randomUUID(), name: "", email: "", type: "Full Pass", accommodation: "None" }]);

               unsubTickets();
               const q = query(collection(db, "tickets"), where("userId", "==", user.uid));
               unsubTickets = onSnapshot(q, (snap) => {
                  setPaidTickets(snap.docs.map(d => ({ ...d.data(), id: d.id })).filter(ticket => ["active", "used"].includes(ticket.status)));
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
            return {
               userName: person.name,
               passType: person.type,
               accommodation: person.accommodation || "None",
               roomId: person.roomId || null,
               draftId: String(person.id),
               attendeeEmail: (person.email || "").trim(),
               commission: commissionFor(person.type)
            };
         });

         const token = await auth.currentUser.getIdToken();
         const res = await fetch('/api/tickets/create', {
            method: 'POST',
            headers: {
               'Content-Type': 'application/json',
               'Authorization': `Bearer ${token}`,
               ...(await appCheckHeaders())
            },
            body: JSON.stringify({
               isGuest: false,
               isPromoterRegistration: true, 
               tickets: ticketsPayload
            })
         });

         const data = await res.json();
         if (!res.ok) throw new Error(data.error || "Failed to generate tickets");

         setPaidTickets(previous => [...new Map([...previous, ...data.tickets].map(ticket => [ticket.id, ticket])).values()]);
         setActiveTab("history");
         saveRoster([{ id: crypto.randomUUID(), name: "", email: "", type: "Full Pass", accommodation: "None" }]);
         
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
               <div className="absolute inset-0 bg-white/60 backdrop-blur-sm animate-in fade-in" onClick={() => setShowInfoModal(false)}></div>
               <div className="relative bg-white w-full max-w-lg rounded-[2rem] border border-gray-100 p-8 md:p-10 shadow-2xl animate-in zoom-in-95 duration-200">
                  <h2 className="font-bebas tracking-wide text-4xl text-slate-900 uppercase mb-2">{t('infoTitle')}</h2>
                  <p className="text-sm text-slate-500 font-medium mb-6">{t('infoDesc')}</p>
                  <div className="space-y-4 mb-8">
                     <div className="flex gap-4 items-start"><div className="w-8 h-8 rounded-full bg-salsa-mint/10 text-salsa-mint flex items-center justify-center font-black shrink-0">1</div><div><span className="font-bold text-slate-900 block text-sm font-montserrat">{t('infoStep1')}</span><span className="text-xs text-slate-500 font-montserrat">{t('infoDesc1')}</span></div></div>
                     <div className="flex gap-4 items-start"><div className="w-8 h-8 rounded-full bg-salsa-mint/10 text-salsa-mint flex items-center justify-center font-black shrink-0">2</div><div><span className="font-bold text-slate-900 block text-sm font-montserrat">{t('infoStep2')}</span><span className="text-xs text-slate-500 font-montserrat">{t(canBook ? 'infoDesc2' : 'infoDesc2NoStay')}</span></div></div>
                     <div className="flex gap-4 items-start"><div className="w-8 h-8 rounded-full bg-salsa-mint/10 text-salsa-mint flex items-center justify-center font-black shrink-0">3</div><div><span className="font-bold text-slate-900 block text-sm font-montserrat">{t(canBook ? 'infoStep3' : 'infoStep3NoStay')}</span><span className="text-xs text-slate-500 font-montserrat">{t(canBook ? 'infoDesc3' : 'infoDesc3NoStay')}</span></div></div>
                     <div className="flex gap-4 items-start"><div className="w-8 h-8 rounded-full bg-salsa-mint/10 text-salsa-mint flex items-center justify-center font-black shrink-0">4</div><div><span className="font-bold text-slate-900 block text-sm font-montserrat">{t('infoStep4')}</span><span className="text-xs text-slate-500 font-montserrat">{t('infoDesc4')}</span></div></div>
                  </div>
                  <button onClick={() => setShowInfoModal(false)} className="w-full cursor-pointer bg-salsa-pink text-white font-black py-4 rounded-xl hover:bg-[#d03a78] transition-colors text-xs uppercase tracking-widest font-montserrat">{t('infoGotIt')}</button>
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

            {/* HEADER */}
            <div className="mb-6 flex flex-col gap-3 relative z-30">
               <button onClick={() => setShowInfoModal(true)} className="self-start flex items-center gap-1.5 bg-white border border-gray-200 text-slate-500 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-widest hover:bg-gray-50 hover:text-slate-900 transition-colors cursor-pointer shadow-sm"><Info size={14} /> {t('infoGuideBtn')}</button>
               <h1 className="font-bebas tracking-wide text-5xl md:text-6xl leading-none text-slate-900 uppercase">
                  {userData?.promoterDisplayName ? t('dashTitleUser', { name: userData?.promoterDisplayName }) : t('dashTitleFallback')}
               </h1>
            </div>

            {/* QUICK REFERENCE: prices, name-change rules, commission (current phase highlighted) */}
            <div className="mb-8 relative z-20 animate-in fade-in slide-in-from-bottom-4 duration-700">
               <QuickInfo />
            </div>

            <div className="mb-6 w-full md:w-[400px] relative z-20">
               <TabNavigation
                  tabs={dashboardTabs}
                  activeTab={activeTab}
                  setActiveTab={setActiveTab}
               />
            </div>

            {/* TAB RENDERING */}
            {activeTab === "draft" && <DraftTab groupRows={groupRows} saveRoster={saveRoster} submitGroupToCart={activateDrafts} submitting={submitting} canBook={canBook} />}
            {activeTab === "history" && <HistoryTab onTicketUpdated={(id, patch) => setPaidTickets(previous => previous.map(ticket => ticket.id === id ? { ...ticket, ...patch } : ticket))} onEmailSaved={(id, email) => setPaidTickets(previous => previous.map(ticket => ticket.id === id ? { ...ticket, guestEmail: email } : ticket))} paidTickets={paidTickets} setFullScreenTicket={setFullScreenTicket} canBook={canBook} />}
            
         </div>
      </main>
   );
}