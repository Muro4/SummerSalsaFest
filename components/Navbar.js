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
import { NAV_LINKS } from "@/lib/nav";
import logoImg from "../assets/logo.png";
import { PROMOTER_ROLES } from "@/lib/promoter-compat";

// roles: who sees the link; null means every signed-in user.
const ACCOUNT_LINKS = [
  { href: "/account", label: "myAccount", icon: UserIcon, roles: null },
  { href: "/promoter", label: "dashboard", icon: Shield, roles: [...PROMOTER_ROLES, "superadmin"] },
  { href: "/admin/tickets", label: "ticketsDb", icon: Ticket, roles: ["admin", "superadmin"] },
  { href: "/admin/scanner", label: "gateScanner", icon: QrCode, roles: ["admin", "superadmin", "scanner"] },
  { href: "/admin", label: "adminPanel", icon: ShieldAlert, roles: ["superadmin"] },
];

// Below this width the page links move into the slide-in drawer.
const DESKTOP_QUERY = "(min-width: 1280px)";

// Firebase is loaded after the page appears, so pages that don't use it themselves stay light.
const loadFirebase = () => import("@/lib/navbar-firebase");

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2";

function Avatar({ user, size, ring = "w-10 h-10", inner = "bg-white text-slate-500" }) {
  return (
    <div className={`${ring} rounded-full p-0.5 bg-salsa-pink shrink-0`}>
      <div className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center transition-colors duration-300 ${inner}`}>
        {user.photoURL ? <img src={user.photoURL} alt="" className="w-full h-full object-cover rounded-full" referrerPolicy="no-referrer" /> : <UserIcon size={size} />}
      </div>
    </div>
  );
}

// Right-hand slide-in panel used for the page menu and the account menu on smaller screens.
function Drawer({ onClose, closeLabel, header, footer, children }) {
  return (
    <div className="xl:hidden fixed inset-0 z-[100] flex justify-end font-montserrat" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 flex h-[100dvh] w-[min(22rem,85vw)] flex-col bg-white shadow-[-24px_0_60px_-20px_rgba(15,23,42,0.4)]">
        <div className="flex items-center justify-between gap-4 px-6 pt-5 pb-4 shrink-0">
          <div className="min-w-0 flex-1">{header}</div>
          <button onClick={onClose} aria-label={closeLabel} className={`-mr-2 p-2 rounded-full text-slate-500 hover:text-salsa-pink hover:bg-slate-50 transition-colors ${focusRing}`}>
            <X size={22} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6">{children}</div>
        {footer && <div className="shrink-0 border-t border-slate-100 px-6 py-5 pb-safe">{footer}</div>}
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
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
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

        // Tell the applicant once that their promoter application was decided.
        if (["approved", "rejected"].includes(data.applicationStatus) && !data.applicationNotified) {
          updateDoc(profileRef, { applicationNotified: true }).catch(console.error);
          if (data.applicationStatus === "approved") {
            showPopup({ type: "success", title: t("appApprovedTitle"), message: t("appApprovedMsg"), confirmText: t("appApprovedBtn"), cancelText: t("appDismissBtn"), onConfirm: () => router.push("/promoter") });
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
    const handleKey = event => { if (event.key === "Escape") closeMenus(); };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileMenuOpen || mobileAccountOpen ? "hidden" : "unset";
    return () => { document.body.style.overflow = "unset"; };
  }, [mobileMenuOpen, mobileAccountOpen]);

  const toggleAccountMenu = () => {
    if (window.matchMedia(DESKTOP_QUERY).matches) {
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
  const displayName = userData?.displayName || "Dancer";

  const navBackgroundClass = isHome
    ? (scrolled ? "bg-white shadow-[0_1px_0_rgba(15,23,42,0.08)] py-3" : "bg-transparent py-4 md:py-6")
    : "bg-white border-b border-slate-200/80 py-3";
  const textColorClass = isTransparent ? "text-white" : "text-slate-800";
  const isActive = path => pathname === path;

  const desktopLinkClass = path =>
    `relative py-1.5 rounded-sm transition-colors duration-300 after:absolute after:bottom-0 after:left-0 after:h-[2px] after:rounded-full after:bg-salsa-pink after:transition-all after:duration-300 ${focusRing} ${
      isTransparent ? "focus-visible:ring-offset-transparent" : ""
    } ${isActive(path) ? "after:w-full" : "after:w-0 hover:after:w-full"}`;
  const accountLinkClass = path =>
    `w-full justify-start normal-case tracking-normal text-sm font-semibold ${isActive(path) ? "!text-salsa-pink !bg-salsa-pink/10" : "text-slate-700 hover:!bg-slate-50"}`;

  return (
    <>
      <nav className={`fixed top-0 left-0 w-full z-40 transition-all duration-300 font-montserrat ${navBackgroundClass}`}>
        <div className="max-w-7xl mx-auto px-4 md:px-6 flex items-center justify-between gap-3 sm:gap-6">

          <div className="flex-1 flex justify-start items-center">
            <Link href="/" className={`rounded-lg transition-opacity hover:opacity-80 ${focusRing}`} onClick={closeMenus}>
              <div className={`relative h-11 w-32 transition-[filter] duration-300 ${isTransparent ? "brightness-0 invert" : ""}`}>
                <Image src={logoImg} alt="Summer Salsa Fest" fill sizes="128px" className="object-contain object-left" priority />
              </div>
            </Link>
          </div>

          <div className={`hidden xl:flex justify-center items-center gap-6 2xl:gap-8 text-xs font-bold uppercase tracking-[0.1em] whitespace-nowrap ${textColorClass}`}>
            {NAV_LINKS.map(([href, label]) => (
              <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} className={desktopLinkClass(href)}>{t(label)}</Link>
            ))}
          </div>

          <div className="flex-1 flex justify-end items-center gap-2 md:gap-3">
            <LanguageSwitcher isTransparent={isTransparent} />

            <Link
              href="/cart"
              onClick={closeMenus}
              aria-label={ticketCount > 0 ? `${t("cart")} (${ticketCount})` : t("cart")}
              className={`relative w-11 h-11 flex items-center justify-center rounded-full transition-colors duration-300 ${focusRing} ${isTransparent ? "hover:bg-white/15" : "hover:bg-slate-100 hover:text-salsa-pink"} ${textColorClass}`}
            >
              <ShoppingCart size={21} />
              {ticketCount > 0 && (
                <span className={`absolute top-0.5 right-0.5 min-w-5 h-5 px-1 flex items-center justify-center rounded-full text-[11px] font-black text-white bg-salsa-pink border-2 ${isTransparent ? "border-transparent" : "border-white"}`}>
                  {ticketCount}
                </span>
              )}
            </Link>

            {user ? (
              <div className="relative" ref={dropdownRef}>
                <button
                  onClick={toggleAccountMenu}
                  aria-label={t("myAccount")}
                  aria-expanded={dropdownOpen || mobileAccountOpen}
                  className={`rounded-full transition-transform duration-300 hover:scale-105 ${focusRing}`}
                >
                  <Avatar user={user} size={18} inner={isTransparent ? "bg-slate-900/80 text-white" : "bg-white text-slate-800"} />
                </button>

                {dropdownOpen && (
                  <div className="hidden xl:flex absolute right-0 mt-3 w-64 flex-col rounded-2xl bg-white p-2 ring-1 ring-slate-900/5 shadow-[0_24px_48px_-16px_rgba(15,23,42,0.3)] z-50">
                    <div className="px-3 py-3 mb-1 flex items-center gap-3 border-b border-slate-100">
                      <Avatar user={user} size={16} ring="w-9 h-9" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{displayName}</p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">{user.email}</p>
                      </div>
                    </div>
                    <div className="flex flex-col gap-0.5 pt-1">
                      {visibleAccountLinks.map(({ href, label, icon }) => (
                        <Button key={href} href={href} onClick={() => setDropdownOpen(false)} variant="ghost" size="md" icon={icon} className={accountLinkClass(href)}>{t(label)}</Button>
                      ))}
                      <div className="h-px bg-slate-100 w-full my-1" />
                      <Button onClick={handleSignOut} variant="danger" size="md" icon={LogOut} className="w-full justify-start normal-case tracking-normal text-sm font-semibold">{t("signOut")}</Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden xl:block">
                <Button
                  href="/login"
                  variant={isTransparent ? "ghost" : "secondary"}
                  size="sm"
                  className={`px-6 ${isTransparent ? "!bg-white !text-slate-900 hover:!bg-slate-100" : "hover:!bg-salsa-pink"}`}
                >
                  {t("login")}
                </Button>
              </div>
            )}

            <button
              onClick={() => { setMobileMenuOpen(true); setMobileAccountOpen(false); }}
              aria-label={t("menu")}
              aria-expanded={mobileMenuOpen}
              className={`xl:hidden -mr-1 w-11 h-11 flex items-center justify-center rounded-full transition-colors duration-300 ${focusRing} ${isTransparent ? "hover:bg-white/15" : "hover:bg-slate-100"} ${textColorClass}`}
            >
              <Menu size={26} />
            </button>
          </div>
        </div>
      </nav>

      {mobileMenuOpen && (
        <Drawer
          onClose={() => setMobileMenuOpen(false)}
          closeLabel={t("closeMenu")}
          header={<span className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">{t("menu")}</span>}
          footer={!user && (
            <Button href="/login" onClick={() => setMobileMenuOpen(false)} variant="primary" size="md" className="w-full">{t("login")}</Button>
          )}
        >
          <nav className="flex flex-col pb-6">
            {NAV_LINKS.map(([href, label]) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMobileMenuOpen(false)}
                aria-current={isActive(href) ? "page" : undefined}
                className={`group flex items-center justify-between py-3 border-b border-slate-100 font-bebas text-[2rem] leading-none tracking-wide transition-colors rounded-sm ${focusRing} ${
                  isActive(href) ? "text-salsa-pink" : "text-slate-900 hover:text-salsa-pink"
                }`}
              >
                {t(label)}
                {isActive(href) && <span aria-hidden="true" className="w-2 h-2 rounded-full bg-salsa-pink" />}
              </Link>
            ))}
          </nav>
        </Drawer>
      )}

      {mobileAccountOpen && user && (
        <Drawer
          onClose={() => setMobileAccountOpen(false)}
          closeLabel={t("closeMenu")}
          header={
            <div className="flex items-center gap-3 min-w-0">
              <Avatar user={user} size={18} ring="w-11 h-11" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{displayName}</p>
                <p className="text-xs text-slate-500 truncate mt-0.5">{user.email}</p>
              </div>
            </div>
          }
          footer={
            <Button onClick={handleSignOut} variant="danger" size="md" icon={LogOut} className="w-full">{t("signOut")}</Button>
          }
        >
          <div className="flex flex-col gap-1 py-2">
            {visibleAccountLinks.map(({ href, label, icon }) => (
              <Button key={href} href={href} onClick={() => setMobileAccountOpen(false)} variant="ghost" size="lg" icon={icon} className={accountLinkClass(href)}>{t(label)}</Button>
            ))}
          </div>
        </Drawer>
      )}
    </>
  );
}
