"use client";
import { useEffect, useState, Suspense } from "react";
import { auth, db } from "@/lib/firebase";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { useSearchParams } from "next/navigation"; 
import { useRouter } from "@/routing";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { usePopup } from "@/components/PopupProvider";
import { Loader2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useTranslations } from 'next-intl';
import { getPassStyle, passLabel, ticketDate } from "@/lib/passes";
import SuccessView from "./SuccessView";

function SuccessContent() {
  const t = useTranslations('Success');
  const searchParams = useSearchParams();
  const router = useRouter();
  const { showPopup } = usePopup();

  // Look specifically for the Firebase checkout ID we just set in the route
  const checkoutId = searchParams.get("checkout");
  
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState([]);
  const [downloadingId, setDownloadingId] = useState(null);

  useEffect(() => {
    let unsubscribeSnapshot = null;
    let fallbackTimeout = null;

    const unsubscribeAuth = auth.onAuthStateChanged((currentUser) => {
      if (unsubscribeSnapshot) unsubscribeSnapshot();
      if (fallbackTimeout) clearTimeout(fallbackTimeout);
      
      // PHASE 3 FIX: Protect success page from logged-out visitors
      if (!currentUser || currentUser.isAnonymous) {
        router.replace('/login');
        return;
      }

      // STRICT FILTER: Only fetch tickets that were stamped with this exact checkout session ID
      if (checkoutId) {
        // The owner filter is what lets Firestore rules allow this query.
        const q = query(
          collection(db, "tickets"),
          where("userId", "==", currentUser.uid),
          where("checkoutSessionId", "==", checkoutId)
        );

        unsubscribeSnapshot = onSnapshot(q, snap => {
          const fetchedTickets = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
          setTickets(fetchedTickets);
          
          if (!snap.empty) {
            setLoading(false);
            if (fallbackTimeout) clearTimeout(fallbackTimeout);
          }
        });
      } else {
        // If there's no checkoutId in the URL, don't show old tickets. Just stop loading.
        setLoading(false);
      }

      fallbackTimeout = setTimeout(() => {
        setLoading(false);
      }, 8000);
    });

    return () => {
      if (unsubscribeSnapshot) unsubscribeSnapshot();
      if (fallbackTimeout) clearTimeout(fallbackTimeout);
      unsubscribeAuth();
    };
  }, [checkoutId, router]);

  const handleDownloadPDF = async (ticket) => {
    if (ticket.status !== 'active') return;

    setDownloadingId(ticket.id);
    const element = document.getElementById(`phantom-ticket-${ticket.id}`);
    
    if (!element) {
      setDownloadingId(null);
      return;
    }

    try {
      const { toPng } = await import('html-to-image');
      const { default: jsPDF } = await import('jspdf');

      const dataUrl = await toPng(element, { 
        quality: 1, 
        pixelRatio: 2, 
        backgroundColor: "#ffffff", 
        skipFonts: true,
        fontEmbedCSS: '',
        filter: (node) => !node.classList?.contains('export-ignore'),
        style: { boxShadow: "none", margin: "0", padding: "0" } 
      });

      const img = new Image();
      img.src = dataUrl;
      await new Promise((resolve) => { img.onload = resolve; });

      const pdfW = 360; 
      const pdfH = (img.height * pdfW) / img.width;

      const pdf = new jsPDF({ orientation: "p", unit: "px", format: [pdfW, pdfH] });
      pdf.addImage(dataUrl, "PNG", 0, 0, pdfW, pdfH);
      pdf.save(`SalsaFest_Pass_${ticket.userName.replace(/\s+/g, '_')}.pdf`);
    } catch {
      showPopup({ type: "error", title: t('errDownloadTitle'), message: t('errDownload') });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <>
      {/* PHANTOM TICKETS: Rendered strictly outside the view for pure PDF extraction */}
      <div className="fixed top-0 left-0 pointer-events-none" style={{ opacity: 0.001, zIndex: -10 }}>
        {tickets.map((ticketObj) => (
          <div id={`phantom-ticket-${ticketObj.id}`} key={`phantom-${ticketObj.id}`} className="w-[360px] h-[820px] bg-white flex flex-col overflow-hidden" style={{ fontFamily: 'Arial, sans-serif' }}>
              <div className="p-8 flex items-center justify-center bg-gray-50 border-b-2 border-dashed border-gray-200 shrink-0 min-h-[340px]">
                  <div className="w-[260px] h-[260px] bg-white p-4 rounded-[1.5rem] border border-gray-100 flex items-center justify-center shadow-sm">
                      <QRCodeSVG value={ticketObj.ticketID} size={256} style={{ width: "100%", height: "100%" }} level="H" />
                  </div>
              </div>
              <div className="p-8 flex flex-col flex-1 bg-white">
                  <div className="mb-4">
                      <span className={`inline-flex items-center justify-center px-6 py-2 rounded-full text-[11px] font-black uppercase tracking-widest ${getPassStyle(ticketObj.passType)}`}>
                          {passLabel(ticketObj.passType, t)}
                      </span>
                  </div>
                  <h2 className="text-3xl font-black text-slate-900 uppercase leading-tight mb-2 break-words">{ticketObj.userName}</h2>
                  <p className="font-mono text-gray-500 text-sm font-bold tracking-widest uppercase mb-8">{t('lblId')} {ticketObj.ticketID}</p>
                  
                  <div className="grid grid-cols-2 gap-3 mt-auto">
                      <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                          <span className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{t('lblEvent')}</span>
                          <span className="block text-sm font-black text-slate-900 uppercase">SSF {ticketObj.festivalYear}</span>
                      </div>
                      <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                          <span className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{t('lblPrice')}</span>
                          <span className="block text-sm font-black text-slate-900 uppercase">€{ticketObj.price}</span>
                      </div>
                      <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 col-span-2 flex justify-between items-center">
                          <div>
                              <span className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{t('lblDate')}</span>
                              <span className="block text-sm font-bold text-slate-900">{ticketDate(ticketObj.purchaseDate).date}</span>
                          </div>
                          <div className="text-right">
                              <span className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{t('lblTime')}</span>
                              <span className="block text-sm font-bold text-slate-900">{ticketDate(ticketObj.purchaseDate).time}</span>
                          </div>
                      </div>
                  </div>
              </div>
          </div>
        ))}
      </div>

      <SuccessView
        loading={loading}
        tickets={tickets}
        downloadingId={downloadingId}
        onDownload={handleDownloadPDF}
      />
    </>
  );
}

export default function SuccessPage() {
  return (
    <main className="min-h-screen bg-salsa-white font-montserrat overflow-x-hidden">
      <Navbar />
      <Suspense fallback={<div className="min-h-[80vh] flex items-center justify-center"><Loader2 className="animate-spin text-salsa-pink" size={48} /></div>}>
        <SuccessContent />
      </Suspense>
      <Footer />
    </main>
  );
}