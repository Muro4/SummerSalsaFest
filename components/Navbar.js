"use client";
import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { ShoppingCart, User as UserIcon, LogOut, ShieldAlert, Menu, X, QrCode, Shield, Ticket } from "lucide-react";
import { useTranslations } from "next-intl";
import Button from "@/components/Button";
import { usePopup } from "@/components/PopupProvider";
import LanguageSwitcher from "./LanguageSwitcher";
import { Link, usePathname, useRouter } from "@/routing";
import { getActiveFestivalYear } from "@/lib/utils";
import logoImg from "../assets/logo.png";

const NAV_LINKS = [
  ["/", "home"], ["/tickets", "prices"], ["/info", "info"], ["/artists", "artists"],
  ["/gallery", "gallery"], ["/charity", "charity"], ["/jack-and-jill", "navJackJill"], ["/contact", "contact"],
];

// roles: who sees the link; null means every signed-in user.
const ACCOUNT_LINKS = [
  { href: "/account", label: "myAccount", icon: UserIcon, roles: null },
  { href: "/guest-dancer", label: "dashboard", icon: Shield, roles: ["ambassador", "superadmin"] },
  { href: "/admin/tickets", label: "ticketsDb", icon: Ticket, roles: ["admin", "superadmin"] },
  { href: "/admin/scanner", label: "gateScanner", icon: QrCode, roles: ["admin", "superadmin", "scanner"] },
  { href: "/admin", label: "adminPanel", icon: ShieldAlert, roles: ["superadmin"] },
];

// Firebase is loaded after the page appears, so pages that don't use it themselves stay light.
const loadFirebase = () => import("@/lib/navbar-firebase");

function Avatar({ user, size, ring = "w-10 h-10", inner = "bg-white text-slate-400" }) {
  return (
    <div className={`${ring} rounded-full p-0.5 bg-gradient-to-tr from-salsa-pink via-violet-500 to-salsa-pink shrink-0`}>
      <div className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center transition-colors duration-300 ${inner}`}>
        {user.photoURL ? <img src={user.photoURL} alt="" className="w-full h-full object-cover rounded-full" referrerPolicy="no-referrer" /> : <UserIcon size={size} />}
      </div>
    </div>
  );
}

export default function Navbar() {
  const t = useTranslations("Navbar");
  const [user, setUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [ticketCount, setTicketCount] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileAccountOpen, setMobileAccountOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const dropdownRef = useRef(null);
  const router = useRouter();
  const pathname = usePathname();
  const { showPopup } = usePopup();

  const isHome = pathname === "/";
  const isTransparent = isHome && !scrolled;
  const closeMenus = () => { setDropdownOpen(false); setMobileMenuOpen(false); setMobileAccountOpen(false); };

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Signed-in user, their profile and the number of unpaid passes in the cart.
  useEffect(() => {
    let cancelled = false;
    let unsubAuth = null;
    let unsubTickets = null;

    loadFirebase().then(({ auth, db, onAuthStateChanged, doc, getDoc, updateDoc, collection, onSnapshot, query, where }) => {
      if (cancelled) return;
      unsubAuth = onAuthStateChanged(auth, async currentUser => {
        unsubTickets?.();
        unsubTickets = null;
        // Leftover anonymous sessions are not accounts.
        const signedIn = currentUser && !currentUser.isAnonymous ? currentUser : null;
        setUser(signedIn);
        if (!signedIn) { setUserData(null); setTicketCount(0); return; }

        const ticketsQuery = query(collection(db, "tickets"), where("userId", "==", signedIn.uid), where("status", "==", "pending"), where("festivalYear", "==", getActiveFestivalYear()));
        unsubTickets = onSnapshot(ticketsQuery, snap => setTicketCount(snap.size), error => {
          if (error.code !== "permission-denied") console.warn("Ticket sync issue:", error.message);
        });

        const profileRef = doc(db, "users", signedIn.uid);
        const profile = await getDoc(profileRef);
        if (cancelled || !profile.exists()) return;
        const data = profile.data();
        setUserData(data);

        // Tell the applicant once that their guest dancer application was decided.
        if (["approved", "rejected"].includes(data.applicationStatus) && !data.applicationNotified) {
          updateDoc(profileRef, { applicationNotified: true }).catch(console.error);
          if (data.applicationStatus === "approved") {
            showPopup({ type: "success", title: t("appApprovedTitle"), message: t("appApprovedMsg"), confirmText: t("appApprovedBtn"), cancelText: t("appDismissBtn"), onConfirm: () => router.push("/guest-dancer") });
          } else {
            showPopup({ type: "info", title: t("appRejectedTitle"), message: t("appRejectedMsg"), confirmText: t("appOkBtn") });
          }
        }
      });
    });

    return () => { cancelled = true; unsubAuth?.(); unsubTickets?.(); };
  }, [router, showPopup, t]);

  useEffect(() => {
    const handleClickOutside = event => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) setDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileMenuOpen || mobileAccountOpen ? "hidden" : "unset";
    return () => { document.body.style.overflow = "unset"; };
  }, [mobileMenuOpen, mobileAccountOpen]);

  const toggleAccountMenu = () => {
    if (window.innerWidth >= 768) {
      setDropdownOpen(!dropdownOpen);
    } else {
      setMobileAccountOpen(true);
      setMobileMenuOpen(false);
    }
  };

  const handleSignOut = async () => {
    closeMenus();
    try {
      const { auth, signOut } = await loadFirebase();
      await signOut(auth);
    } catch (err) {
      console.error("Sign out error:", err);
    }
    router.push("/login");
  };

  const visibleAccountLinks = ACCOUNT_LINKS.filter(link => !link.roles || link.roles.includes(userData?.role));

  const navBackgroundClass = isHome
    ? (scrolled ? "bg-white/95 backdrop-blur-md shadow-sm py-3 md:py-4" : "bg-transparent py-4 md:py-6")
    : "bg-white shadow-sm py-3 md:py-4 border-b border-gray-200";
  const textColorClass = isTransparent ? "text-white" : "text-slate-800";
  const isActive = path => pathname === path;

  const desktopLinkClass = path =>
    `relative py-1 transition-all duration-300 after:absolute after:bottom-0 after:left-0 after:h-[2px] after:bg-salsa-pink after:transition-all after:duration-300 ease-in-out ${
      isActive(path) ? "after:w-full" : "after:w-0 hover:after:w-full"
    }`;
  const mobileWrapperClass = path =>
    `px-4 py-5 border-b border-gray-50 flex items-center justify-center transition-colors w-full ${isActive(path) ? "bg-salsa-pink/10" : "active:bg-slate-50"}`;
  const mobileTextClass = path =>
    `font-black text-sm uppercase tracking-widest text-center transition-colors ${isActive(path) ? "text-salsa-pink" : "text-slate-800"}`;
  const accountLinkClass = (path, isMobile = false) =>
    `w-full justify-start ${isActive(path) ? "!text-salsa-pink !bg-salsa-pink/10" : isMobile ? "text-slate-800" : "text-slate-600"}`;

  return (
    <>
      <nav className={`fixed top-0 left-0 w-full z-40 transition-all duration-300 font-montserrat ${navBackgroundClass}`}>
        <div className="max-w-7xl mx-auto px-4 md:px-6 flex items-center justify-between">

          <div className="flex-1 flex justify-start items-center">
            <Link href="/" className="hover:opacity-80 transition-opacity" onClick={closeMenus}>
              <div className={`relative h-11 w-32 transition-all duration-300 ${isTransparent ? "brightness-0 invert" : "brightness-0 opacity-85"}`}>
                <Image src={logoImg} alt="Salsa Fest Logo" fill className="object-contain object-left" priority />
              </div>
            </Link>
          </div>

          <div className={`hidden md:flex justify-center items-center gap-8 text-[11px] font-black uppercase tracking-widest ${textColorClass}`}>
            {NAV_LINKS.map(([href, label]) => (
              <Link key={href} href={href} className={desktopLinkClass(href)}>{t(label)}</Link>
            ))}
          </div>

          <div className="flex-1 flex justify-end items-center gap-3 md:gap-4">
            <LanguageSwitcher isTransparent={isTransparent} />

            <div className="relative flex items-center justify-center">
              <Link href="/cart" onClick={closeMenus} className={`relative w-10 h-10 md:w-11 md:h-11 flex items-center justify-center rounded-full transition-all duration-300 border border-transparent ${isTransparent ? "hover:bg-white/20" : "hover:bg-slate-100 hover:text-salsa-pink"} ${textColorClass}`}>
                <ShoppingCart size={20} className="md:w-[22px] md:h-[22px]" />
                {ticketCount > 0 && (
                  <span className={`absolute -top-1 -right-1 md:-top-0.5 md:-right-0.5 w-4 h-4 md:w-5 md:h-5 flex items-center justify-center rounded-full text-[9px] md:text-[11px] font-black text-white bg-salsa-pink border-2 shadow-sm ${isTransparent ? "border-transparent" : "border-white"}`}>
                    {ticketCount}
                  </span>
                )}
              </Link>
            </div>

            {user ? (
              <div className="relative" ref={dropdownRef}>
                <button onClick={toggleAccountMenu} className="rounded-full shadow-md hover:shadow-lg hover:scale-105 transition-all duration-300 cursor-pointer">
                  <Avatar user={user} size={18} inner={isTransparent ? "bg-slate-900/80 text-white" : "bg-white text-slate-800"} />
                </button>

                {dropdownOpen && (
                  <div className="hidden md:flex absolute right-0 mt-4 w-64 bg-white rounded-3xl shadow-2xl p-3 border border-gray-100 flex-col animate-in fade-in slide-in-from-top-2 duration-200 z-50">
                    <div className="px-4 py-3 border-b border-gray-50 mb-3 flex items-center gap-3">
                      <Avatar user={user} size={16} ring="w-9 h-9" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-black text-slate-900 truncate">{userData?.displayName || "Dancer"}</p>
                        <p className="text-[11px] font-bold text-slate-500 truncate lowercase tracking-wide mt-0.5">{user.email}</p>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1">
                      {visibleAccountLinks.map(({ href, label, icon }) => (
                        <Button key={href} href={href} onClick={() => setDropdownOpen(false)} variant="ghost" size="md" icon={icon} className={accountLinkClass(href)}>{t(label)}</Button>
                      ))}
                      <div className="h-px bg-gray-100 w-full my-2" />
                      <Button onClick={handleSignOut} variant="danger" size="md" icon={LogOut} className="w-full justify-start">{t("signOut")}</Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <Button href="/login" variant={isTransparent ? "ghost" : "secondary"} size="sm" className={`hidden md:flex px-8 transition-all duration-300 shadow-md ${isTransparent ? "!bg-white !text-slate-900 hover:!bg-gray-100" : "hover:!bg-salsa-pink"}`}>
                {t("login")}
              </Button>
            )}

            <div className="md:hidden relative">
              <button onClick={() => { setMobileMenuOpen(true); setMobileAccountOpen(false); }} aria-label={t("menu")} className={`p-2 transition-colors duration-300 ${textColorClass} cursor-pointer`}>
                <Menu size={28} />
              </button>
            </div>
          </div>
        </div>
      </nav>

      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-[100] flex justify-end font-montserrat">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-300" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-[70%] bg-white h-[100dvh] shadow-2xl flex flex-col animate-in slide-in-from-right duration-300 z-10">
            <div className="flex items-center justify-between p-4 border-b border-gray-100 shrink-0">
              <span className="font-black text-slate-900 uppercase tracking-widest text-xs truncate">{t("menu")}</span>
              <button onClick={() => setMobileMenuOpen(false)} className="p-2 -mr-2 text-slate-400 hover:text-salsa-pink transition-colors">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto flex flex-col">
              {NAV_LINKS.map(([href, label]) => (
                <Link key={href} href={href} onClick={() => setMobileMenuOpen(false)} className={mobileWrapperClass(href)}><span className={mobileTextClass(href)}>{t(label)}</span></Link>
              ))}
            </div>
            {!user && (
              <div className="p-4 border-t border-gray-100 shrink-0 pb-safe">
                <Button href="/login" onClick={() => setMobileMenuOpen(false)} variant="primary" size="md" className="w-full justify-center text-xs">{t("login")}</Button>
              </div>
            )}
          </div>
        </div>
      )}

      {mobileAccountOpen && user && (
        <div className="md:hidden fixed inset-0 z-[100] flex justify-end font-montserrat">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-300" onClick={() => setMobileAccountOpen(false)} />
          <div className="relative w-[70%] bg-white h-[100dvh] shadow-2xl flex flex-col animate-in slide-in-from-right duration-300 z-10">
            <div className="p-4 bg-slate-50 border-b border-gray-100 flex flex-col items-center justify-center shrink-0 relative">
              <button onClick={() => setMobileAccountOpen(false)} className="absolute top-4 right-4 p-1 text-slate-400 hover:text-salsa-pink transition-colors"><X size={20} /></button>
              <div className="mb-2"><Avatar user={user} size={20} ring="w-12 h-12" /></div>
              <div className="w-full text-center min-w-0">
                <p className="text-sm font-black text-slate-900 truncate tracking-tight leading-tight">{userData?.displayName || "Dancer"}</p>
                <p className="text-[10px] font-bold text-slate-500 truncate tracking-widest mt-0.5">{user.email}</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2">
              {visibleAccountLinks.map(({ href, label, icon }) => (
                <Button key={href} href={href} onClick={() => setMobileAccountOpen(false)} variant="ghost" size="lg" icon={icon} className={accountLinkClass(href, true)}>{t(label)}</Button>
              ))}
            </div>

            <div className="p-4 border-t border-gray-100 shrink-0 pb-safe">
              <Button onClick={handleSignOut} variant="danger" size="md" className="w-full justify-center text-xs shadow-sm">{t("signOut")}</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
