"use client";

import { useId, useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PageHeader from "@/components/ui/PageHeader";
import Tabs from "@/components/ui/Tabs";
import { MapPin, Plus, BedDouble, ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";

const CARD = "rounded-3xl bg-white ring-1 ring-slate-900/5 shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)]";

const VENUES = [
  {
    key: "venue1",
    map: "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3455.4723564554483!2d28.024766005037964!3d43.25782794375787!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x40a4f925ce066ce1%3A0x2656e289c2bed1b9!2z0JLQsNGA0L3QtdC90YHQutC4INGB0LLQvtCx0L7QtNC10L0g0YPQvdC40LLQtdGA0YHQuNGC0LXRgiAi0KfQtdGA0L3QvtGA0LjQt9C10YYg0KXRgNCw0LHRitGAIg!5e0!3m2!1sen!2sbg!4v1773153290390!5m2!1sen!2sbg",
    link: "https://www.google.com/maps/search/?api=1&query=Varna+Free+University+Chernorizets+Hrabar",
  },
  {
    key: "venue2",
    map: "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2906.066094722916!2d28.026275676782408!3d43.25003657112416!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x40a457000712be27%3A0xaacbf088342cb7f5!2sAsh%20beach%20bar!5e0!3m2!1sen!2sbg!4v1793466966579!5m2!1sen!2sbg",
    link: "https://www.google.com/maps/search/?api=1&query=Ash+Beach+Bar+Varna",
  },
];

// Section title shared by every block on the page.
function SectionTitle({ id, children, className = "" }) {
  return (
    <h2 id={id} className={`font-bebas text-4xl md:text-5xl leading-none tracking-wide uppercase text-slate-900 ${className}`}>
      {children}
    </h2>
  );
}

// One info desk: where it is and its opening hours.
function Infodesk({ title, location, hours, note }) {
  return (
    <div className={`${CARD} p-6 sm:p-8`}>
      <h3 className="font-bebas text-3xl leading-none tracking-wide uppercase text-slate-900">{title}</h3>
      <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-500">
        <MapPin size={15} aria-hidden="true" className="shrink-0 text-salsa-pink-deep" /> {location}
      </p>
      <dl className="mt-5 divide-y divide-slate-100 border-y border-slate-100">
        {hours.map(([day, time]) => (
          <div key={day} className="flex items-center justify-between gap-4 py-3 text-sm sm:text-base">
            <dt className="font-semibold text-slate-700">{day}</dt>
            <dd className="font-bold tabular-nums text-slate-900">{time}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-4 text-sm text-slate-500">{note}</p>}
    </div>
  );
}

export default function InfoPage() {
  const t = useTranslations("Info");
  const days = t.raw("schedule.days");
  const [selectedDay, setSelectedDay] = useState("friday");
  const [openFaq, setOpenFaq] = useState(null);
  const [activeMap, setActiveMap] = useState(null);
  const uid = useId();
  const panelId = `schedule-panel${uid}`;

  const day = days.find(d => d.key === selectedDay) ?? days[0];
  const faqs = [1, 2, 3, 4].map(n => ({ q: t(`faq${n}q`), a: t(`faq${n}a`) }));

  return (
    <main className="min-h-screen flex flex-col bg-salsa-white font-montserrat">
      <Navbar />

      <PageHeader display title={`${t("heroTitle1")} ${t("heroTitle2")}`} lede={t("heroPre")} />

      <div className="w-full max-w-5xl mx-auto px-4 md:px-6 pb-16 md:pb-24 flex flex-col gap-16 md:gap-24">

        {/* ACCOMMODATION: worth reading before anything else */}
        <aside aria-labelledby="notice-title" className="flex flex-col sm:flex-row gap-4 sm:gap-6 rounded-3xl bg-white/70 p-6 sm:p-8 ring-1 ring-salsa-pink/20">
          <span className="flex w-11 h-11 sm:w-12 sm:h-12 shrink-0 items-center justify-center rounded-full bg-salsa-pink/10 text-salsa-pink-deep">
            <BedDouble size={22} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="notice-title" className="font-bebas text-3xl leading-none tracking-wide uppercase text-slate-900">{t("noticeTitle")}</h2>
            <p className="mt-3 max-w-3xl text-[15px] sm:text-base leading-relaxed text-slate-600 text-pretty">{t("noticeDesc")}</p>
          </div>
        </aside>

        {/* DAILY SCHEDULE */}
        <section aria-labelledby="schedule-title">
          <SectionTitle id="schedule-title" className="mb-6">{t("scheduleTitle")}</SectionTitle>
          <Tabs items={days} selected={day.key} onSelect={setSelectedDay} label={t("scheduleDays")} panelId={panelId} />

          <div
            id={panelId}
            role="tabpanel"
            aria-labelledby={`${panelId}-tab-${day.key}`}
            className={`${CARD} mt-5 overflow-hidden`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-6 sm:px-8 pt-6 sm:pt-7 pb-4">
              <h3 className="font-bebas text-3xl sm:text-4xl leading-none tracking-wide uppercase text-slate-900">{day.label}</h3>
              <p className="text-sm font-semibold text-salsa-pink-deep">{day.tagline}</p>
            </div>

            <ol key={day.key} className="divide-y divide-slate-100 border-t border-slate-100 animate-in fade-in duration-300">
              {day.items.map((item, i) => (
                <li key={i} className="grid sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-6 gap-y-1.5 px-6 sm:px-8 py-5 sm:py-6">
                  <p className="font-bebas text-2xl sm:text-[1.75rem] leading-none tracking-wide tabular-nums text-slate-900 sm:pt-0.5">{item.time}</p>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <h4 className="text-base sm:text-lg font-extrabold leading-snug text-slate-900">{item.title}</h4>
                      {item.notIncluded && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">{t("notIncluded")}</span>
                      )}
                    </div>
                    {item.location && (
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
                        <MapPin size={14} aria-hidden="true" className="shrink-0 text-slate-400" /> {item.location}
                      </p>
                    )}
                    {item.description && <p className="mt-2 max-w-xl text-sm sm:text-[15px] leading-relaxed text-slate-600">{item.description}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* INFO DESKS */}
        <section aria-labelledby="infodesks-title">
          <SectionTitle id="infodesks-title" className="mb-6">{t("infodesksTitle")}</SectionTitle>
          <div className="grid md:grid-cols-2 gap-5 md:gap-6">
            <Infodesk
              title={t("mainInfodeskTitle")}
              location={t("mainInfodeskLocation")}
              hours={[
                [t("friday"), t("mainInfodeskFridayTime")],
                [t("saturday"), t("mainInfodeskSatSunTime")],
                [t("sunday"), t("mainInfodeskSatSunTime")],
              ]}
              note={t("mainInfodeskBreaks")}
            />
            <Infodesk
              title={t("beachInfodeskTitle")}
              location={t("beachInfodeskLocation")}
              hours={[
                [t("friday"), t("beachInfodeskTime")],
                [t("saturday"), t("beachInfodeskTime")],
                [t("sunday"), t("beachInfodeskTime")],
              ]}
            />
          </div>
        </section>
      </div>

      {/* VENUES: full-width panels. Hover (or tap on phones) opens one up and brings its map to colour. */}
      <section aria-labelledby="venues-title">
        <div className="max-w-5xl mx-auto px-4 md:px-6 text-center">
  <SectionTitle id="venues-title" className="mb-6">
    {t("venuesTitle")}
  </SectionTitle>
</div>
        <div className="flex flex-col md:flex-row h-[34rem] md:h-[32rem] bg-slate-900 overflow-hidden">
          {VENUES.map(({ key, map, link }, i) => {
            const isActive = activeMap === i;
            return (
              <article
                key={key}
                className={`group relative min-h-0 transition-[flex-grow] duration-700 ease-out-soft md:hover:grow-[1.5] md:focus-within:grow-[1.5] ${isActive ? "grow-[2] md:grow" : "grow"} basis-0 ${i === 0 ? "border-b md:border-b-0 md:border-r border-white/15" : ""}`}
              >
                <div className="absolute inset-0 bg-slate-800 md:grayscale md:group-hover:grayscale-0 md:group-focus-within:grayscale-0 transition-[filter] duration-700">
                  <iframe
                    src={map}
                    title={t(`${key}Title`)}
                    className="w-full h-full border-0"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    allowFullScreen
                  />
                  {/* darkens the map so the text reads; fades out on hover, or when the panel is open on phones */}
                  <div aria-hidden="true" className={`absolute inset-0 pointer-events-none bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-slate-950/10 transition-opacity duration-700 md:group-hover:opacity-60 md:group-focus-within:opacity-60 ${isActive ? "opacity-60" : "opacity-100"}`} />
                </div>

                {/* on phones the first tap opens the panel, so the map can then be used */}
                {!isActive && (
                  <button type="button" onClick={() => setActiveMap(i)} aria-label={t(`${key}Title`)} className="absolute inset-0 z-20 md:hidden cursor-pointer" />
                )}

                <div className="relative z-10 h-full pointer-events-none flex flex-col justify-end items-start gap-3 p-6 sm:p-8 md:p-10">
                  <span className="rounded-full bg-white/15 backdrop-blur px-3 py-1 text-xs font-bold text-white">{t(`${key}Pre`)}</span>
                  <h3 className="font-bebas text-4xl md:text-5xl leading-none tracking-wide uppercase text-white">{t(`${key}Title`)}</h3>
                  <p className="flex items-start gap-2 text-sm md:text-base text-white/90">
                    <MapPin size={17} aria-hidden="true" className="mt-0.5 shrink-0" /> {t(`${key}Addr`)}
                  </p>
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pointer-events-auto mt-1 inline-flex items-center gap-1.5 rounded-lg text-sm font-bold text-white underline decoration-salsa-pink decoration-2 underline-offset-4 hover:decoration-white outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
                  >
                    {t("openMaps")} <ArrowUpRight size={16} aria-hidden="true" />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="flex-grow w-full max-w-5xl mx-auto px-4 md:px-6 py-16 md:py-24 pb-20 md:pb-28">
        {/* FAQ */}
        <section aria-labelledby="faq-title" className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-6 lg:gap-12 items-start">
          <SectionTitle id="faq-title" className="lg:sticky lg:top-28 text-balance">{t("faqTitle")}</SectionTitle>

          <div className="divide-y divide-slate-200 border-y border-slate-200">
            {faqs.map((faq, i) => {
              const isOpen = openFaq === i;
              const answerId = `faq-answer-${i}${uid}`;
              return (
                <div key={i}>
                  <h3>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : i)}
                      aria-expanded={isOpen}
                      aria-controls={answerId}
                      className="group w-full flex items-center justify-between gap-4 py-5 text-left text-base sm:text-lg font-bold text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-4 focus-visible:ring-offset-salsa-white rounded-sm"
                    >
                      {faq.q}
                      <span className={`flex w-8 h-8 shrink-0 items-center justify-center rounded-full transition-[background-color,color,rotate] duration-300 ${isOpen ? "rotate-45 bg-salsa-pink-deep text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 group-hover:ring-slate-300"}`}>
                        <Plus size={16} aria-hidden="true" />
                      </span>
                    </button>
                  </h3>
                  <div
                    id={answerId}
                    className={`grid transition-[grid-template-rows] duration-300 ease-out-soft ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                  >
                    <div className="overflow-hidden" inert={!isOpen || undefined}>
                      <p className="pb-6 pr-12 max-w-2xl text-[15px] sm:text-base leading-relaxed text-slate-600">{faq.a}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <Footer />
    </main>
  );
}
