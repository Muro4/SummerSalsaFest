"use client";
import { CalendarClock, CircleDollarSign, Tag } from "lucide-react";
import { useTranslations } from "next-intl";
import { ON_SITE_FULL_PASS, pricingTable } from "@/lib/pricing";
import { NAME_CHANGE_FEE, nameChangePolicy } from "@/lib/name-change";
import { COMMISSIONS } from "@/lib/passes";
import { getActiveFestivalYear, getNow } from "@/lib/utils";

// Compact reference strip for ambassadors: prices, name-change rules and commission.
// Each section highlights the phase that applies today, so the strip answers
// "what applies right now" at a glance instead of listing every rule in full.

function festivalYearFor(now) {
  // Mirrors getPriceAtDate: after August the next festival's deadlines apply.
  let year = getActiveFestivalYear(now);
  if (now.getMonth() > 7 && year === now.getFullYear()) year += 1;
  return year;
}

function pricePhase(now, year) {
  const deadlines = [`${year}/03/31 23:59:59`, `${year}/05/31 23:59:59`, `${year}/07/29 23:59:59`].map(date => new Date(date));
  const index = deadlines.findIndex(deadline => now <= deadline);
  return index === -1 ? 3 : index;
}

function NowMarker({ label, tone }) {
  return (
    <span className={`mt-1 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest ${tone}`}>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
      {label}
    </span>
  );
}

function SectionTitle({ icon: Icon, children, aside }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-slate-500">
        <Icon size={14} aria-hidden="true" className="text-salsa-pink" /> {children}
      </h2>
      {aside}
    </div>
  );
}

export default function QuickInfo() {
  const t = useTranslations("AmbassadorDashboard");
  const now = getNow();
  const year = festivalYearFor(now);
  const currentPrice = pricePhase(now, year);
  const nameStatus = nameChangePolicy(year, now).status;
  // The Performers Pass follows the same phases (index 3, at the door, keeps the late price).
  const performersPrice = pricingTable["Performers Pass"][Math.min(currentPrice, 2)];

  const prices = [
    { label: t("deadline1"), value: pricingTable["Full Pass"][0] },
    { label: t("deadline2"), value: pricingTable["Full Pass"][1] },
    { label: t("deadline3"), value: pricingTable["Full Pass"][2] },
    { label: t("onSpot"), value: ON_SITE_FULL_PASS },
  ];

  const nameSteps = [
    { status: "free", value: t("nameFree"), when: t("nameFreeWhen"), full: t("transferFree"), bar: "bg-emerald-400", text: "text-emerald-600" },
    { status: "fee", value: `${NAME_CHANGE_FEE} €`, when: t("nameFeeWhen"), full: t("transferFee"), bar: "bg-amber-400", text: "text-amber-600" },
    { status: "closed", value: t("nameClosed"), when: t("nameClosedWhen"), full: t("transferClosed"), bar: "bg-rose-400", text: "text-rose-600" },
  ];

  const commissions = [
    { label: t("passFull"), value: COMMISSIONS["Full Pass"], tone: "text-emerald-500" },
    { label: t("passPerformers"), value: COMMISSIONS["Performers Pass"], tone: "text-emerald-500" },
    { label: t("passFree"), value: 0, tone: "text-slate-300" },
  ];

  return (
    <section aria-label={t("quickInfoLabel")} className="grid grid-cols-1 divide-y divide-gray-100 overflow-hidden rounded-[2rem] border border-gray-100 bg-white shadow-sm lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.8fr)] lg:divide-x lg:divide-y-0">

      {/* PRICES */}
      <div className="p-5 md:p-6">
        <SectionTitle icon={Tag} aside={
          <span className="inline-flex items-center gap-2 rounded-full bg-violet-50 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-violet-700">
            {t("passPerformers")} <span className="font-bebas text-lg leading-none tracking-wide">{performersPrice} €</span>
          </span>
        }>
          {t("pricingSubtitle")}
        </SectionTitle>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {prices.map((phase, index) => {
            const current = index === currentPrice;
            return (
              <li key={phase.label} aria-current={current ? "step" : undefined}
                className={`rounded-2xl px-3 py-2 transition-colors ${current ? "bg-pink-50 ring-1 ring-salsa-pink/30" : index < currentPrice ? "bg-slate-50 opacity-50" : "bg-slate-50"}`}>
                <span className="block text-[11px] font-bold uppercase tracking-widest text-slate-500">{phase.label}</span>
                <span className={`block font-bebas text-3xl leading-none tracking-wide ${current ? "text-salsa-pink" : "text-slate-900"} ${index < currentPrice ? "line-through decoration-2" : ""}`}>{phase.value} €</span>
                {current && <NowMarker label={t("now")} tone="text-salsa-pink" />}
              </li>
            );
          })}
        </ol>
      </div>

      {/* NAME CHANGES */}
      <div className="p-5 md:p-6">
        <SectionTitle icon={CalendarClock}>{t("policyTitle")}</SectionTitle>
        <ol className="grid grid-cols-3 gap-2">
          {nameSteps.map(step => {
            const current = step.status === nameStatus;
            return (
              <li key={step.status} title={step.full} aria-current={current ? "step" : undefined} className={current ? "" : "opacity-50"}>
                <span aria-hidden="true" className={`block h-1.5 rounded-full ${current ? step.bar : "bg-slate-200"}`} />
                <span className={`mt-2 block font-bebas text-2xl leading-none tracking-wide ${current ? step.text : "text-slate-700"}`}>{step.value}</span>
                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">{step.when}</span>
                {current && <NowMarker label={t("now")} tone={step.text} />}
                <span className="sr-only">{step.full}</span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* COMMISSION */}
      <div className="p-5 md:p-6">
        <SectionTitle icon={CircleDollarSign}>{t("commissionsTitle")}</SectionTitle>
        <dl className="grid grid-cols-3 gap-2 lg:grid-cols-1 lg:gap-1">
          {commissions.map(item => (
            <div key={item.label} className="flex flex-col lg:flex-row lg:items-baseline lg:justify-between lg:gap-2">
              <dt className="text-[11px] font-bold uppercase tracking-widest text-slate-500">{item.label}</dt>
              <dd className={`font-bebas text-2xl leading-none tracking-wide ${item.tone}`}>{item.value} €</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
