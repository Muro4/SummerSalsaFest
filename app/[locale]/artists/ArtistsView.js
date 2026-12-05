"use client";
import { useState, useMemo } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PageHeader from "@/components/ui/PageHeader";
import Tabs from "@/components/ui/Tabs";
import Image from "next/image";
import { Instagram, Sparkles } from "lucide-react";
import { useTranslations, useLocale } from 'next-intl';
import Emoji from "@/components/Emoji";

const PANEL_ID = "artists-panel";

// One person or act: the photo, with a white info card laid over its bottom edge.
function ArtistCard({ artist, index, featured, locale }) {
  const genre = artist.genre?.[locale] || artist.genre?.en;
  const country = artist.country?.[locale] || artist.country?.en;

  return (
    <li
      className="group relative w-full aspect-[3/4] rounded-[2rem] overflow-hidden shadow-xl bg-slate-100 animate-in fade-in zoom-in duration-500"
      style={{ animationDelay: `${(index % 6) * 100}ms` }}
    >
      {artist.imageUrl && (
        <Image
          src={artist.imageUrl}
          alt={artist.name}
          fill
          sizes={featured
            ? "(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
            : "(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"}
          className="motion-zoom object-cover transition-transform duration-700 ease-out-soft group-hover:scale-[1.04]"
        />
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-slate-900/60 via-transparent to-transparent pointer-events-none" />

      <div className="absolute bottom-4 left-4 right-4 bg-white p-5 rounded-2xl flex items-center justify-between gap-4 shadow-lg">
        <Emoji className="flex flex-col text-left min-w-0">
          {genre && (
            <span className="text-xs font-black uppercase tracking-[0.16em] text-salsa-pink-deep mb-1 block truncate">{genre}</span>
          )}
          <h3 title={artist.name} className={`font-bebas text-slate-900 tracking-wide leading-none mb-1.5 truncate ${featured ? "text-4xl" : "text-3xl"}`}>
            {artist.name}
          </h3>
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-[0.12em]">
            {artist.flag && <span aria-hidden="true" className="text-sm leading-none">{artist.flag}</span>}
            <span className="truncate">{country}</span>
          </div>
        </Emoji>

        {/* only shown when the artist has an Instagram link */}
        {artist.instagramUrl && (
          <a
            href={artist.instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Instagram: ${artist.name}`}
            className="shrink-0 flex items-center justify-center bg-gray-50 hover:bg-salsa-pink-deep text-slate-500 hover:text-white p-3.5 rounded-xl transition-colors duration-300 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
          >
            <Instagram size={22} strokeWidth={2.5} aria-hidden="true" />
          </a>
        )}
      </div>
    </li>
  );
}

// Interactive part of the artists page; the list itself is loaded on the server (page.js).
export default function ArtistsView({ artists, festivalYear }) {
  const t = useTranslations('Artists');
  const locale = useLocale();
  const [activeCategory, setActiveCategory] = useState("artists");

  const categories = [
    { key: "artists", label: t('catArtists') },
    { key: "djs", label: t('catDjs') },
    { key: "media", label: t('catMedia') },
  ];

  // The Artists tab shows the stars first, larger; the other tabs show just their own category.
  const { stars, regular } = useMemo(() => {
    const stars = [], regular = [];
    for (const artist of artists) {
      const cat = artist.category || "stars";
      if (activeCategory === "artists" && cat === "stars") stars.push(artist);
      else if (cat === activeCategory) regular.push(artist);
    }
    return { stars, regular };
  }, [artists, activeCategory]);

  const isEmpty = stars.length === 0 && regular.length === 0;

  return (
    <main className="min-h-screen bg-salsa-white font-montserrat flex flex-col">
      <Navbar />

      <PageHeader display title={t('heroTitle1')} lede={t('heroDesc', { year: festivalYear })}>
        <div className="flex justify-center">
          <Tabs items={categories} selected={activeCategory} onSelect={setActiveCategory} label={t('heroTitle1')} panelId={PANEL_ID} className="sm:justify-center" />
        </div>
      </PageHeader>

      <section
        id={PANEL_ID}
        role="tabpanel"
        aria-labelledby={`${PANEL_ID}-tab-${activeCategory}`}
        className="flex-grow w-full max-w-7xl mx-auto px-4 md:px-6 pb-20 md:pb-28"
      >
        {isEmpty ? (
          <div className="mx-auto max-w-2xl rounded-3xl border-2 border-dashed border-salsa-mint bg-white/60 px-6 py-16 md:py-20 text-center animate-in fade-in duration-500">
            <span className="mx-auto mb-5 flex w-16 h-16 items-center justify-center rounded-full bg-salsa-mint/25 text-teal-700">
              <Sparkles size={28} aria-hidden="true" />
            </span>
            <p className="font-bebas text-4xl md:text-5xl leading-none tracking-wide uppercase text-slate-900">{t('empty')}</p>
          </div>
        ) : (
          <div key={activeCategory} className="flex flex-col gap-12 md:gap-16">
            {stars.length > 0 && (
              <ul className="grid gap-8 md:gap-10 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
                {stars.map((artist, i) => <ArtistCard key={artist.id} artist={artist} index={i} featured locale={locale} />)}
              </ul>
            )}
            {regular.length > 0 && (
              <ul className="grid gap-8 md:gap-10 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {regular.map((artist, i) => <ArtistCard key={artist.id} artist={artist} index={i} locale={locale} />)}
              </ul>
            )}
          </div>
        )}
      </section>

      <Footer />
    </main>
  );
}
