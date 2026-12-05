"use client";
import { useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase";
import { updateProfile, sendPasswordResetEmail, signOut } from "firebase/auth";
import { doc, getDoc, collection, query, where, onSnapshot, setDoc } from "firebase/firestore";
import { useRouter } from "@/routing";
import { usePopup } from "@/components/PopupProvider";
import TicketModal from "@/components/TicketModal";
import { Loader2 } from "lucide-react";
import { useTranslations } from 'next-intl';
import { getActiveFestivalYear } from "@/lib/utils";
import AccountView from "./AccountView";

export default function AccountPage() {
  const t = useTranslations('Account');

  const [activeTab, setActiveTab] = useState("tickets");
  const [userData, setUserData] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  const [isEditingName, setIsEditingName] = useState(false);
  const [editNameValue, setEditNameValue] = useState("");

  const [isEditingAmbName, setIsEditingAmbName] = useState(false);
  const [editAmbNameValue, setEditAmbNameValue] = useState("");

  const [resetCooldown, setResetCooldown] = useState(0);

  const [selectedYear, setSelectedYear] = useState(getActiveFestivalYear().toString());

  const [ticketSearch, setTicketSearch] = useState("");
  const [passFilter, setPassFilter] = useState("all");

  const [fullScreenTicket, setFullScreenTicket] = useState(null);
  const [hasApplied, setHasApplied] = useState(false);

  const router = useRouter();
  const { showPopup } = usePopup();

  // --- VALIDATION LOGIC ---
  const isValidNameStr = (str) => /^[\p{L}\s\-']+$/u.test(str);
  const isValidAmbTagStr = (str) => /^[\p{L}\p{N}\s\-']+$/u.test(str);
  const isWithinWordLimit = (str) => str.trim().split(/\s+/).length <= 5;

  const isNameInvalid = editNameValue.length > 0 && (!isValidNameStr(editNameValue) || !isWithinWordLimit(editNameValue));
  const isAmbNameInvalid = editAmbNameValue.length > 0 && (!isValidAmbTagStr(editAmbNameValue) || !isWithinWordLimit(editAmbNameValue));


  useEffect(() => {
    let timer;
    if (resetCooldown > 0) {
      timer = setInterval(() => setResetCooldown((prev) => prev - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [resetCooldown]);

  useEffect(() => {
    let unsubTickets = () => { };
    const unsubAuth = auth.onAuthStateChanged(async (user) => {
      if (user && !user.isAnonymous) {
        const uDoc = await getDoc(doc(db, "users", user.uid));
        if (uDoc.exists()) {
          const profile = uDoc.data();
          setUserData(profile);
          setEditNameValue(profile.displayName || "");
          setEditAmbNameValue(profile.ambassadorDisplayName || "");
        }

        try {
          const appDoc = await getDoc(doc(db, "ambassador_requests", user.uid));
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

  const handleUpdateAmbassadorName = async () => {
    if (!editAmbNameValue.trim() || isAmbNameInvalid) return;
    setLoading(true);
    try {
      await setDoc(doc(db, "users", auth.currentUser.uid), { ambassadorDisplayName: editAmbNameValue.trim() }, { merge: true });
      setUserData(prev => ({ ...prev, ambassadorDisplayName: editAmbNameValue.trim() }));
      setIsEditingAmbName(false);
      showPopup({ type: "success", title: t('popSaveTitle'), message: t('popSaveAmbMsg'), confirmText: t('popDoneBtn') });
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
    ticket.festivalYear?.toString() === selectedYear &&
    (passFilter === "all" || ticket.passType === passFilter) &&
    (ticket.userName?.toLowerCase().includes(ticketSearch.toLowerCase()) || ticket.ticketID?.toLowerCase().includes(ticketSearch.toLowerCase()))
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
      <AccountView
        userData={userData}
        tickets={filteredTickets}
        hasApplied={hasApplied}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        setTicketSearch={setTicketSearch}
        passFilter={passFilter}
        setPassFilter={setPassFilter}
        selectedYear={selectedYear}
        setSelectedYear={setSelectedYear}
        onOpenTicket={setFullScreenTicket}
        name={{ editing: isEditingName, setEditing: setIsEditingName, value: editNameValue, setValue: setEditNameValue, invalid: isNameInvalid, onSave: handleUpdateName }}
        ambName={{ editing: isEditingAmbName, setEditing: setIsEditingAmbName, value: editAmbNameValue, setValue: setEditAmbNameValue, invalid: isAmbNameInvalid, onSave: handleUpdateAmbassadorName }}
        resetCooldown={resetCooldown}
        onResetPassword={handleResetPassword}
        onSignOut={handleSignOut}
      />
    </>
  );
}
