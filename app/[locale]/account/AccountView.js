"use client";
import { Ticket, Settings, Calendar, Clock, ShoppingBag, User as UserIcon, Mail, LogOut, Key, Pencil, Check, Users, Sparkles, Shield, Expand } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useTranslations } from 'next-intl';
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Button from "@/components/Button";
import PageHeader from "@/components/ui/PageHeader";
import TabNavigation from "@/components/TabNavigation";
import CustomDropdown from "@/components/CustomDropdown";
import { generateYearOptions } from "@/lib/constants";
import { getPassStyle, passLabel, ticketDate } from "@/lib/passes";
import { isPromoterRole, promoterDisplayNameOf } from "@/lib/promoter-compat";

const PANEL_ID = "account-panel";
const CARD = "rounded-3xl bg-white ring-1 ring-slate-900/5 shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)]";
const SHADOW = "[filter:drop-shadow(0_18px_24px_rgba(15,23,42,0.10))_drop-shadow(0_1px_2px_rgba(15,23,42,0.06))]";

// A paid pass in the list: details on the left, tear line with notches, QR stub on the right
// (as on the tickets page, in the cart and in the PDF). Opens the full-screen ticket.
function PassCard({ ticket, onOpen, t }) {
  const { date, time } = ticketDate(ticket.purchaseDate);
  const isActive = ticket.status === 'active';

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(ticket)}
        aria-label={`${passLabel(ticket.passType, t)}: ${ticket.userName}. ${t('tapExpand')}`}
        className={`${SHADOW} ${isActive ? "" : "opacity-70 grayscale-[0.4]"} group block w-full text-left rounded-3xl outline-none focus-visible:ring-4 focus-visible:ring-salsa-pink focus-visible:ring-offset-2 focus-visible:ring-offset-salsa-white`}
      >
        <article className="ticket-notched [--stub:7.5rem] sm:[--stub:9.5rem] [--notch:12px] [--n1x:calc(100%_-_var(--stub))] [--n1y:0px] [--n2x:calc(100%_-_var(--stub))] [--n2y:100%] grid grid-cols-[minmax(0,1fr)_var(--stub)] rounded-3xl bg-white transition-transform duration-300 group-hover:-translate-y-0.5">

          {/* DETAILS */}
          <div className="min-w-0 p-5 sm:p-6">
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
              {/* pass type: the first thing you read */}
              <span className={`inline-flex rounded-full px-4 sm:px-5 pt-2 pb-1.5 font-bebas text-2xl sm:text-[1.7rem] leading-none tracking-wide whitespace-nowrap ${getPassStyle(ticket.passType)}`}>
                {passLabel(ticket.passType, t)}
              </span>
              {/* status: quiet, top-right corner (drops to its own line, still on the right, when the pill is long) */}
              <span className={`ml-auto -mt-0.5 inline-flex items-center gap-1.5 text-xs font-semibold ${isActive ? "text-emerald-700" : "text-slate-400"}`}>
                <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-emerald-500" : "bg-slate-300"}`} />
                {isActive ? t('statusActive') : t('statusUsed')}
              </span>
            </div>

            <h3 title={ticket.userName} className="mt-3 truncate text-xl sm:text-2xl font-black uppercase leading-tight text-slate-900">{ticket.userName}</h3>
            <p className="mt-1 font-mono text-sm font-bold tracking-[0.12em] uppercase text-slate-500">{t('lblId')} {ticket.ticketID}</p>

            <p className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-medium tabular-nums text-slate-400">
              <span className="inline-flex items-center gap-1"><Calendar size={12} aria-hidden="true" /> {date}</span>
              <span className="inline-flex items-center gap-1"><Clock size={12} aria-hidden="true" /> {time}</span>
            </p>
          </div>

          {/* QR STUB */}
          <div className="flex flex-col items-center justify-center gap-2.5 rounded-r-3xl border-l-2 border-dashed border-slate-300 bg-slate-50 p-3 sm:p-4">
            <div className="rounded-xl bg-white p-2 ring-1 ring-slate-200 transition-transform duration-300 group-hover:scale-[1.04]">
              <QRCodeSVG value={ticket.ticketID} size={96} level="H" className="w-16 h-16 sm:w-20 sm:h-20" />
            </div>
            <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 transition-colors group-hover:text-slate-900">
              <Expand size={12} aria-hidden="true" /> <span className="text-center leading-tight">{t('tapExpand')}</span>
            </span>
          </div>
        </article>
      </button>
    </li>
  );
}

// One row of the profile card: icon, label and value, with an optional action on the right.
function ProfileRow({ icon: Icon, label, children, action }) {
  return (
    <div className="flex items-start sm:items-center justify-between gap-3 sm:gap-4 py-4">
      <div className="flex items-start sm:items-center gap-3 sm:gap-4 flex-1 min-w-0">
        <span className="grid w-10 h-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">
          <Icon size={18} aria-hidden="true" />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-slate-500">{label}</p>
          <div className="mt-0.5">{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

// An editable name: shows the value, or an input with Save while editing.
function EditableName({ id, label, editing, setEditing, value, setValue, invalid, error, onSave, display, t }) {
  if (!editing) return <p className="truncate text-sm sm:text-base font-bold uppercase text-slate-900">{display}</p>;
  return (
    <form onSubmit={e => { e.preventDefault(); onSave(); }} className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          maxLength={50}
          value={value}
          onChange={e => setValue(e.target.value)}
          aria-label={label}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${id}-error` : undefined}
          autoFocus
          className={`min-w-0 flex-1 h-10 rounded-xl border bg-white px-3 text-base sm:text-sm font-bold uppercase text-slate-900 outline-none transition-[border-color,box-shadow] focus:ring-4 ${invalid ? 'border-red-400 focus:border-red-500 focus:ring-red-500/10' : 'border-slate-200 focus:border-slate-900 focus:ring-slate-900/5'}`}
        />
        <Button type="submit" variant="secondary" size="sm" icon={Check} disabled={invalid || !value.trim()} className="!min-h-10">
          <span className="hidden sm:inline">{t('btnSave')}</span>
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)} className="!min-h-10 !px-2.5">
          <span aria-hidden="true">✕</span><span className="sr-only">{t('popCancel')}</span>
        </Button>
      </div>
      {invalid && <p id={`${id}-error`} className="text-sm font-medium text-red-600 animate-in fade-in duration-200">{error}</p>}
    </form>
  );
}

// The account screen. Data and actions come from the page.
export default function AccountView({
  userData, tickets, hasApplied,
  activeTab, setActiveTab,
  selectedYear, setSelectedYear,
  onOpenTicket, canRename, onRename, name, promoterName,
  resetCooldown, onResetPassword, onSignOut,
}) {
  const t = useTranslations('Account');
  const isPromoter = isPromoterRole(userData?.role) || userData?.role === 'superadmin';
  const tabs = [
    { id: "tickets", label: t('tabPasses'), icon: Ticket },
    { id: "settings", label: t('tabSettings'), icon: Settings },
  ];

  return (
    <main className="min-h-screen flex flex-col bg-salsa-white font-montserrat">
      <Navbar />

      <PageHeader align="left" title={t('title')} lede={t('subtitle')}>
        {/* the account's own sliding switcher; on the passes tab the year switch shares its row */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="w-full md:w-[400px]">
            <TabNavigation tabs={tabs} activeTab={activeTab} setActiveTab={setActiveTab} />
          </div>
          {activeTab === "tickets" && (
            <div className="ml-auto flex items-center gap-2">
              {/* one entry point for all passes; the dialog asks which pass to rename */}
              {canRename && (
                <Button variant="ghost" size="sm" icon={Pencil} onClick={onRename} aria-haspopup="dialog">{t('renameBtn')}</Button>
              )}
              <CustomDropdown icon={Calendar} value={selectedYear} onChange={setSelectedYear} options={generateYearOptions()} variant="quiet" />
            </div>
          )}
        </div>
      </PageHeader>

      <section
        id={PANEL_ID}
        className="flex-grow w-full max-w-7xl mx-auto px-4 md:px-6 pb-20 md:pb-28"
      >
        <div key={activeTab} className="animate-in fade-in slide-in-from-bottom-2 duration-300">

          {activeTab === "tickets" && (
            <>
              {tickets.length > 0 ? (
                <ul className="grid lg:grid-cols-2 gap-5 md:gap-6">
                  {tickets.map(ticket => <PassCard key={ticket.id} ticket={ticket} onOpen={onOpenTicket} t={t} />)}
                </ul>
              ) : (
                <div className="mx-auto max-w-2xl rounded-3xl border-2 border-dashed border-salsa-mint bg-white/60 px-6 py-16 md:py-20 text-center">
                  <span className="mx-auto mb-5 flex w-16 h-16 items-center justify-center rounded-full bg-salsa-mint/25 text-teal-700">
                    <ShoppingBag size={30} aria-hidden="true" />
                  </span>
                  <h2 className="font-bebas text-4xl md:text-5xl leading-none tracking-wide uppercase text-slate-900">{t('emptyTitle')}</h2>
                  <Button href="/tickets" variant="primary" size="lg" className="mt-8">{t('browseBtn')}</Button>
                </div>
              )}
            </>
          )}

          {activeTab === "settings" && (
            <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-6 md:gap-8 items-start">

              {/* PROFILE */}
              <div className={`${CARD} p-6 md:p-8`}>
                <h2 className="font-bebas text-4xl leading-none tracking-wide uppercase text-slate-900">{t('profTitle')}</h2>
                <div className="mt-4 divide-y divide-slate-100">
                  <ProfileRow
                    icon={UserIcon}
                    label={t('lblHolder')}
                    action={!name.editing && <Button variant="ghost" size="sm" icon={Pencil} onClick={() => name.setEditing(true)} aria-label={t('btnEdit')} className="!px-2.5 sm:!px-4"><span className="hidden sm:inline">{t('btnEdit')}</span></Button>}
                  >
                    <EditableName id="edit-name" label={t('lblHolder')} {...name} error={t('errName')} display={userData?.displayName} t={t} />
                  </ProfileRow>

                  <ProfileRow
                    icon={Mail}
                    label={t('lblEmail')}
                    action={<span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200"><Check size={12} aria-hidden="true" /> {t('lblVerified')}</span>}
                  >
                    <p className="truncate text-sm sm:text-base font-semibold text-slate-900">{userData?.email}</p>
                  </ProfileRow>

                  <ProfileRow
                    icon={Shield}
                    label={t('lblRole')}
                    action={userData?.role === 'user' && (hasApplied ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                        <Clock size={13} aria-hidden="true" /> {t('rolePending')}
                      </span>
                    ) : (
                      <Button href="/apply" variant="secondary" size="sm" icon={Sparkles} className="whitespace-normal text-center">{t('applyPromoter')}</Button>
                    ))}
                  >
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${isPromoter ? 'bg-salsa-mint/30 text-teal-800' : 'bg-slate-100 text-slate-600'}`}>
                      {isPromoterRole(userData?.role) ? t('rolePromoter') : userData?.role === 'superadmin' ? t('roleAdmin') : t('roleUser')}
                    </span>
                  </ProfileRow>

                  {isPromoter && (
                    <ProfileRow
                      icon={Users}
                      label={t('lblPromoterTag')}
                      action={!promoterName.editing && <Button variant="ghost" size="sm" icon={Pencil} onClick={() => promoterName.setEditing(true)} aria-label={t('btnEdit')} className="!px-2.5 sm:!px-4"><span className="hidden sm:inline">{t('btnEdit')}</span></Button>}
                    >
                      <EditableName id="edit-promoter-name" label={t('lblPromoterTag')} {...promoterName} error={t('errPromoterName')} display={promoterDisplayNameOf(userData) || t('notSet')} t={t} />
                    </ProfileRow>
                  )}
                </div>
              </div>

              {/* SECURITY */}
              <div className={`${CARD} p-6 md:p-8`}>
                <h2 className="font-bebas text-4xl leading-none tracking-wide uppercase text-slate-900">{t('secTitle')}</h2>
                <div className="mt-6 grid sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={onResetPassword}
                    disabled={resetCooldown > 0}
                    className="flex flex-col items-start gap-1 rounded-2xl bg-slate-50 p-5 text-left ring-1 ring-slate-200/70 transition-[box-shadow,background-color] hover:bg-white hover:ring-slate-900 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-slate-50 disabled:hover:ring-slate-200/70 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
                  >
                    <span className="mb-2 grid w-10 h-10 place-items-center rounded-xl bg-white text-slate-600 ring-1 ring-slate-200"><Key size={18} aria-hidden="true" /></span>
                    <span className="text-sm font-bold text-slate-900">{resetCooldown > 0 ? t('btnResetWait', { s: resetCooldown }) : t('btnReset')}</span>
                    <span className="text-sm text-slate-500">{t('descReset')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="flex flex-col items-start gap-1 rounded-2xl bg-red-50/60 p-5 text-left ring-1 ring-red-100 transition-[box-shadow,background-color] hover:bg-red-50 hover:ring-red-400 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
                  >
                    <span className="mb-2 grid w-10 h-10 place-items-center rounded-xl bg-white text-red-500 ring-1 ring-red-100"><LogOut size={18} aria-hidden="true" /></span>
                    <span className="text-sm font-bold text-red-700">{t('btnSignOut')}</span>
                    <span className="text-sm text-red-600/80">{t('descSignOut')}</span>
                  </button>
                </div>
              </div>

            </div>
          )}
        </div>
      </section>

      <Footer />
    </main>
  );
}
