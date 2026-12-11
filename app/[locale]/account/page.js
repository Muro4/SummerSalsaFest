"use client";
import { useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase";
import { updateProfile, sendPasswordResetEmail, signOut } from "firebase/auth";
import { doc, getDoc, collection, query, where, onSnapshot, setDoc } from "firebase/firestore";
import { useRouter } from "@/routing";
import { usePopup } from "@/components/PopupProvider";
import TicketModal from "@/components/TicketModal";
import NameChangeCheckoutDialog, { renamableTickets } from "@/components/account/NameChangeCheckoutDialog";
import { roomError, roomRequest } from "@/lib/room-client";
import { Loader2 } from "lucide-react";
import { useTranslations } from 'next-intl';
import { getActiveFestivalYear } from "@/lib/utils";
import AccountView from "./AccountView";
import { isPromoterRole, promoterDisplayNameOf } from "@/lib/promoter-compat";

export default function AccountPage() {
  const t = useTranslations('Account');
  const r = useTranslations('RoomSystem');

  const [activeTab, setActiveTab] = useState("tickets");
  const [userData, setUserData] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  const [isEditingName, setIsEditingName] = useState(false);
  const [editNameValue, setEditNameValue] = useState("");

  const [isEditingPromoterName, setIsEditingPromoterName] = useState(false);
  const [editPromoterNameValue, setEditPromoterNameValue] = useState("");

  const [resetCooldown, setResetCooldown] = useState(0);

  const [selectedYear, setSelectedYear] = useState(getActiveFestivalYear().toString());

  const [fullScreenTicket, setFullScreenTicket] = useState(null);
  const [hasApplied, setHasApplied] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);

  const router = useRouter();
  const { showPopup } = usePopup();

  // --- VALIDATION LOGIC ---
  const isValidNameStr = (str) => /^[\p{L}\s\-']+$/u.test(str);
  const isValidPromoterTagStr = (str) => /^[\p{L}\p{N}\s\-']+$/u.test(str);
  const isWithinWordLimit = (str) => str.trim().split(/\s+/).length <= 5;

  const isNameInvalid = editNameValue.length > 0 && (!isValidNameStr(editNameValue) || !isWithinWordLimit(editNameValue));
  const isPromoterNameInvalid = editPromoterNameValue.length > 0 && (!isValidPromoterTagStr(editPromoterNameValue) || !isWithinWordLimit(editPromoterNameValue));


  useEffect(() => {
    let timer;
    if (resetCooldown > 0) {
      timer = setInterval(() => setResetCooldown((prev) => prev - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [resetCooldown]);

  // Back from Stripe after paying a name-change fee (?nameChange=<checkout id>). Ask the server to
  // check the payment with Stripe and apply the new name now, instead of waiting for the webhook.
  // The passes list is live, so the card shows the new name as soon as it is written.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkoutId = params.get("nameChange");
    if (!checkoutId) return;

    let cancelled = false;
    const confirm = async (attempt = 0) => {
      try {
        const result = await roomRequest("/api/tickets/name-checkout/confirm", { checkoutId });
        if (cancelled) return;
        if (result.status === "completed") {
          showPopup({ type: "success", title: t('renamePaidTitle'), message: t('renamePaidMsg', { name: result.userName }), confirmText: t('popGotItBtn') });
        } else if (result.status === "pending" && attempt < 5) {
          // Card payments are usually confirmed by the time Stripe redirects; give slower ones a few seconds.
          setTimeout(() => confirm(attempt + 1), 2000);
        } else if (result.status === "pending") {
          showPopup({ type: "info", title: t('renamePendingTitle'), message: t('renamePendingMsg'), confirmText: t('popGotItBtn') });
        } else {
          showPopup({ type: "error", title: t('renameUnpaidTitle'), message: t('renameUnpaidMsg'), confirmText: t('popCloseBtn') });
        }
      } catch (err) {
        if (!cancelled) showPopup({ type: "error", title: t('renameFailTitle'), message: t('renameFailMsg', { reason: roomError(r, err) }), confirmText: t('popCloseBtn') });
      }
    };
    // The request needs the signed-in user, which Firebase restores shortly after the page loads.
    const unsubscribe = auth.onAuthStateChanged(user => {
      if (!user || user.isAnonymous || cancelled) return;
      unsubscribe();
      // Drop the parameter only now, so a reload before this point still confirms.
      params.delete("nameChange");
      const rest = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
      confirm();
    });
    return () => { cancelled = true; unsubscribe(); };
  }, [showPopup, t, r]);

  useEffect(() => {
    let unsubTickets = () => { };
    const unsubAuth = auth.onAuthStateChanged(async (user) => {
      if (user && !user.isAnonymous) {
        const uDoc = await getDoc(doc(db, "users", user.uid));
        if (uDoc.exists()) {
          const profile = uDoc.data();
          setUserData(profile);
          setEditNameValue(profile.displayName || "");
          setEditPromoterNameValue(promoterDisplayNameOf(profile));
        }

        try {
          const appDoc = await getDoc(doc(db, "promoter_requests", user.uid));
          if (appDoc.exists()) setHasApplied(true);
        } catch (err) {
          console.warn("Could not fetch request status:", err.message);
        }

        const q = query(collection(db, "tickets"), where("userId", "==", user.uid));

        unsubTickets = onSnapshot(q, (snap) => {
          setTickets(snap.docs.map(d => ({ id: d.id, ...d.data() })));
          setLoading(false);
        });
      } else {
        router.push("/login");
      }
    });
    return () => { unsubAuth(); unsubTickets(); };
  }, [router]);

  const handleUpdateName = async () => {
    if (!editNameValue.trim() || isNameInvalid) return;
    setLoading(true);
    try {
      await updateProfile(auth.currentUser, { displayName: editNameValue.trim() });
      await setDoc(doc(db, "users", auth.currentUser.uid), { displayName: editNameValue.trim() }, { merge: true });
      setUserData(prev => ({ ...prev, displayName: editNameValue.trim() }));
      setIsEditingName(false);
      showPopup({ type: "success", title: t('popSaveTitle'), message: t('popSaveNameMsg'), confirmText: t('popDoneBtn') });
    } catch { showPopup({ type: "error", title: t('popErrTitle'), message: t('popErrMsg'), confirmText: t('popCloseBtn') }); }
    setLoading(false);
  };

  const handleUpdatePromoterName = async () => {
    if (!editPromoterNameValue.trim() || isPromoterNameInvalid) return;
    setLoading(true);
    try {
      await setDoc(doc(db, "users", auth.currentUser.uid), { promoterDisplayName: editPromoterNameValue.trim() }, { merge: true });
      setUserData(prev => ({ ...prev, promoterDisplayName: editPromoterNameValue.trim() }));
      setIsEditingPromoterName(false);
      showPopup({ type: "success", title: t('popSaveTitle'), message: t('popSavePromoterMsg'), confirmText: t('popDoneBtn') });
    } catch { showPopup({ type: "error", title: t('popErrTitle'), message: t('popErrMsg'), confirmText: t('popCloseBtn') }); }
    setLoading(false);
  };

  const handleResetPassword = async () => {
    try {
      await sendPasswordResetEmail(auth, auth.currentUser.email);
      setResetCooldown(60);
      showPopup({ type: "success", title: t('popResetTitle'), message: t('popResetMsg'), confirmText: t('popGotItBtn') });
    } catch { showPopup({ type: "error", title: t('popErrTitle'), message: t('popErrMsg'), confirmText: t('popCloseBtn') }); }
  };

  const handleSignOut = () => {
    showPopup({
      type: "info", title: t('popOutTitle'), message: t('popOutMsg'), confirmText: t('popOutConfirm'), cancelText: t('popCancel'),
      onConfirm: async () => { await signOut(auth); router.push("/"); }
    });
  };

  const filteredTickets = tickets.filter(ticket =>
    ticket.status !== "pending" &&
    ticket.festivalYear?.toString() === selectedYear
  ).sort((a, b) => new Date(b.purchaseDate) - new Date(a.purchaseDate));

  useEffect(() => {
    if (!fullScreenTicket) return;
    const handleKeyDown = (e) => {
      const currentIndex = filteredTickets.findIndex(ticket => ticket.id === fullScreenTicket.id);
      if (e.key === "ArrowRight" && currentIndex < filteredTickets.length - 1) setFullScreenTicket(filteredTickets[currentIndex + 1]);
      else if (e.key === "ArrowLeft" && currentIndex > 0) setFullScreenTicket(filteredTickets[currentIndex - 1]);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullScreenTicket, filteredTickets]);

  // Promoters and admins rename from their own dashboards; attendees pay the fee here.
  const isPromoter = isPromoterRole(userData?.role) || userData?.role === "superadmin";
  const renamable = renamableTickets(tickets).sort((a, b) => new Date(b.purchaseDate) - new Date(a.purchaseDate));

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-salsa-white" role="status"><Loader2 className="animate-spin text-salsa-pink" size={48} /></div>;

  return (
    <>
      {fullScreenTicket && (
        <TicketModal
          ticket={fullScreenTicket}
          ticketsList={filteredTickets}
          setTicket={setFullScreenTicket}
          onClose={() => setFullScreenTicket(null)}
        />
      )}
      {renameOpen && renamable.length > 0 && <NameChangeCheckoutDialog tickets={renamable} onClose={() => setRenameOpen(false)} />}
      <AccountView
        userData={userData}
        tickets={filteredTickets}
        hasApplied={hasApplied}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        selectedYear={selectedYear}
        setSelectedYear={setSelectedYear}
        onOpenTicket={setFullScreenTicket}
        canRename={!isPromoter && renamable.length > 0}
        onRename={() => setRenameOpen(true)}
        name={{ editing: isEditingName, setEditing: setIsEditingName, value: editNameValue, setValue: setEditNameValue, invalid: isNameInvalid, onSave: handleUpdateName }}
        promoterName={{ editing: isEditingPromoterName, setEditing: setIsEditingPromoterName, value: editPromoterNameValue, setValue: setEditPromoterNameValue, invalid: isPromoterNameInvalid, onSave: handleUpdatePromoterName }}
        resetCooldown={resetCooldown}
        onResetPassword={handleResetPassword}
        onSignOut={handleSignOut}
      />
    </>
  );
}
