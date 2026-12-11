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
import { useLocale, useTranslations } from 'next-intl';
import { downloadTicketPdf } from "@/lib/ticket-download";
import SuccessView from "./SuccessView";

function SuccessContent() {
  const t = useTranslations('Success');
  const searchParams = useSearchParams();
  const router = useRouter();
  const { showPopup } = usePopup();
  const locale = useLocale();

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
    try {
      // Built on the server from the ticket itself (lib/ticket-pdf.js).
      await downloadTicketPdf(ticket.id, locale);
    } catch {
      showPopup({ type: "error", title: t('errDownloadTitle'), message: t('errDownload') });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <>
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