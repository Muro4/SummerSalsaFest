"use client";
import { useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase";
import { collection, query, where, onSnapshot, doc, deleteDoc, writeBatch } from "firebase/firestore";
import { useRouter } from "@/routing";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PageHeader from "@/components/ui/PageHeader";
import { usePopup } from "@/components/PopupProvider";
import { useTranslations } from 'next-intl';
import { calculateFinalPrice } from "@/lib/pricing";
import CartView from "./CartView";
import { getActiveFestivalYear } from "@/lib/utils";

export default function Cart() {
  const t = useTranslations('Cart');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isPaying, setIsPaying] = useState(false);
  const router = useRouter();
  const { showPopup } = usePopup();

  useEffect(() => {
    let unsubSnap = null;
    const unsubAuth = auth.onAuthStateChanged(user => {
      if (unsubSnap) {
        unsubSnap();
        unsubSnap = null;
      }
      if (user && !user.isAnonymous) {
        // Checkout only accepts this festival's tickets, so older unpaid ones are not shown.
        const q = query(collection(db, "tickets"), where("userId", "==", user.uid), where("status", "==", "pending"), where("festivalYear", "==", getActiveFestivalYear()));
        unsubSnap = onSnapshot(q, 
          (snap) => {
            setItems(snap.docs.map(d => ({ id: d.id, ...d.data() })));
            setLoading(false);
          },
          (error) => {
            console.error("Cart fetch error:", error);
            setLoading(false);
          }
        );
      } else {
        setItems([]);
        setLoading(false);
      }
    });
    return () => {
      unsubAuth();
      if (unsubSnap) unsubSnap();
    };
  }, []);

  // Show what checkout will charge today, not the price stored when the pass was added.
  const priceOf = item => calculateFinalPrice(item.passType, !item.ambassadorId);
  const total = items.reduce((sum, item) => sum + priceOf(item), 0);

  const handleClearCart = () => {
    showPopup({
      type: "error",
      title: t('popupClearTitle'),
      message: t('popupClearMsg'),
      confirmText: t('popupClearBtn'),
      cancelText: t('popupCancelBtn'),
      onConfirm: async () => {
        const batch = writeBatch(db);
        items.forEach(item => { batch.delete(doc(db, "tickets", item.id)); });
        await batch.commit();
      }
    });
  };

  const confirmRemoveItem = (id, userName) => {
    showPopup({
      type: "info", 
      title: t('popupRemoveTitle'), 
      message: t('popupRemoveMsg', { name: userName }), 
      confirmText: t('popupRemoveBtn'), 
      cancelText: t('popupKeepBtn'),
      onConfirm: async () => await deleteDoc(doc(db, "tickets", id))
    });
  };

  const handleCheckout = async () => {
    if (!auth.currentUser) {
      router.push("/login");
      return;
    }

    // Free passes are created active and never reach the cart, so everything here is paid.
    setIsPaying(true);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
        body: JSON.stringify({ items: items.map(item => ({ id: item.id })) }),
      });
      const data = await response.json().catch(() => ({}));
      if (data.url) { window.location.href = data.url; return; }
      const message = { salesPaused: t('errSalesPaused'), purchaseLimit: t('errPurchaseLimit') }[data.error] || t('errCheckout');
      showPopup({ type: "error", title: t('popupChkErrTitle'), message, confirmText: t('popupCloseBtn') });
    } catch {
      showPopup({ type: "error", title: t('popupChkErrTitle'), message: t('errCheckout'), confirmText: t('popupCloseBtn') });
    }
    setIsPaying(false);
  };

  return (
    <main className="min-h-screen flex flex-col bg-salsa-white font-montserrat">
      <Navbar />
      <PageHeader align="left" title={t('headerTitle')} lede={t('headerSubtitle')} />
      <div className="flex-grow max-w-7xl mx-auto px-4 md:px-6 w-full pb-20 md:pb-28">
        <CartView
          items={items}
          loading={loading}
          priceOf={priceOf}
          total={total}
          isPaying={isPaying}
          onCheckout={handleCheckout}
          onRemove={confirmRemoveItem}
          onClear={handleClearCart}
        />
      </div>
      <Footer />
    </main>
  );
}
