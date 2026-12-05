"use client";
import { useState, useEffect, useRef } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PageHeader from "@/components/ui/PageHeader";
import Image from "next/image";
import { X, ChevronLeft, ChevronRight, Expand, Facebook, ArrowUpRight } from "lucide-react";
import { useTranslations } from 'next-intl';

const FB_ALBUMS = "https://www.facebook.com/SummerSalsaFestVarna/photos_albums";
const ROUND_BTN = "grid place-items-center rounded-full bg-white/10 text-white backdrop-blur-md transition-colors hover:bg-salsa-pink-deep outline-none focus-visible:ring-2 focus-visible:ring-white";

export default function GalleryPage() {
  const t = useTranslations('Gallery');
  const [selectedIndex, setSelectedIndex] = useState(null);
  const closeRef = useRef(null);
  const openerRef = useRef(null);

  // public/images/1.jpg … 25.jpg; heights vary to give the masonry grid its rhythm.
  const galleryImages = Array.from({ length: 25 }, (_, i) => ({
    id: i + 1,
    src: `/images/${i + 1}.jpg`,
    width: 800,
    height: 800 + (i % 3) * 200,
    alt: t('photoAlt', { number: i + 1 }),
  }));
  const count = galleryImages.length;
  const isOpen = selectedIndex !== null;

  const open = (index, e) => { openerRef.current = e.currentTarget; setSelectedIndex(index); };
  const closeLightbox = () => setSelectedIndex(null);
  const step = (e, delta) => {
    e?.stopPropagation();
    setSelectedIndex(prev => (prev + delta + count) % count);
  };

  // Keyboard, scroll lock and focus: focus moves into the viewer and back to the photo that opened it.
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setSelectedIndex(null);
      if (e.key === "ArrowRight") setSelectedIndex(prev => (prev + 1) % count);
      if (e.key === "ArrowLeft") setSelectedIndex(prev => (prev - 1 + count) % count);
    };
    window.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const opener = openerRef.current;
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = '';
      opener?.focus();
    };
  }, [isOpen, count]);

  // Phones: keep the swipe strip on the current photo.
  useEffect(() => {
    if (selectedIndex !== null) {
      document.getElementById(`gallery-slide-${selectedIndex}`)?.scrollIntoView({ behavior: 'instant', inline: 'center' });
    }
  }, [selectedIndex]);

  return (
    <main className="min-h-screen flex flex-col bg-salsa-white font-montserrat">
      <Navbar />

      <PageHeader display title={t('heroTitle1')}>
        <a
          href={FB_ALBUMS}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-3 rounded-full bg-white py-2 pl-2 pr-5 ring-1 ring-slate-200 shadow-sm transition-[box-shadow,ring-color] hover:ring-slate-300 hover:shadow-md outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
        >
          <span className="grid w-10 h-10 place-items-center rounded-full bg-[#1877F2] text-white">
            <Facebook size={20} aria-hidden="true" />
          </span>
          <span className="text-sm font-bold text-slate-900">{t('fbTitle')}</span>
          <ArrowUpRight size={18} aria-hidden="true" className="text-slate-400 transition-colors group-hover:text-slate-900" />
        </a>
      </PageHeader>

      {/* MASONRY GRID */}
      <section className="flex-grow w-full max-w-7xl mx-auto px-4 md:px-6 pb-20 md:pb-28 animate-in fade-in duration-700">
        <ul className="columns-2 md:columns-3 gap-3 sm:gap-4 md:gap-6">
          {galleryImages.map((img, index) => (
            <li key={img.id} className="mb-3 sm:mb-4 md:mb-6 break-inside-avoid">
              <button
                type="button"
                onClick={e => open(index, e)}
                aria-label={t('open', { number: index + 1 })}
                className="group relative block w-full overflow-hidden rounded-2xl md:rounded-[var(--radius-media)] bg-slate-100 cursor-zoom-in outline-none focus-visible:ring-4 focus-visible:ring-salsa-pink focus-visible:ring-offset-2 focus-visible:ring-offset-salsa-white"
              >
                <Image
                  src={img.src}
                  alt={img.alt}
                  width={img.width}
                  height={img.height}
                  sizes="(max-width: 768px) 50vw, 33vw"
                  priority={index < 6}
                  className="motion-zoom w-full h-auto object-cover transition-transform duration-700 ease-out-soft group-hover:scale-[1.04]"
                />
                <span aria-hidden="true" className="absolute inset-0 bg-slate-900/0 transition-colors duration-500 group-hover:bg-slate-900/15" />
                <span aria-hidden="true" className="absolute right-3 bottom-3 hidden md:grid w-10 h-10 place-items-center rounded-full bg-white/90 text-slate-900 opacity-0 translate-y-1 transition-[opacity,translate] duration-300 group-hover:opacity-100 group-hover:translate-y-0">
                  <Expand size={18} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* FULLSCREEN VIEWER */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('viewer')}
          className="fixed inset-0 z-[100] bg-slate-950/95 backdrop-blur-xl flex items-center justify-center animate-in fade-in duration-300"
          onClick={closeLightbox}
        >
          <button
            ref={closeRef}
            type="button"
            onClick={(e) => { e.stopPropagation(); closeLightbox(); }}
            aria-label={t('close')}
            className={`${ROUND_BTN} absolute top-4 right-4 md:top-6 md:right-6 w-11 h-11 md:w-12 md:h-12 z-[120]`}
          >
            <X size={24} aria-hidden="true" />
          </button>

          {/* Desktop: one photo with arrows */}
          <div className="hidden md:flex relative items-center justify-center w-full h-full px-28">
            <button type="button" onClick={e => step(e, -1)} aria-label={t('prev')} className={`${ROUND_BTN} absolute left-8 lg:left-12 w-14 h-14 z-50`}>
              <ChevronLeft size={30} aria-hidden="true" />
            </button>

            <div className="relative w-full h-[85vh]" onClick={(e) => e.stopPropagation()}>
              <Image
                key={selectedIndex}
                src={galleryImages[selectedIndex].src}
                alt={galleryImages[selectedIndex].alt}
                fill
                sizes="100vw"
                quality={90}
                priority
                className="object-contain animate-in fade-in zoom-in-95 duration-300"
              />
            </div>

            <button type="button" onClick={e => step(e, 1)} aria-label={t('next')} className={`${ROUND_BTN} absolute right-8 lg:right-12 w-14 h-14 z-50`}>
              <ChevronRight size={30} aria-hidden="true" />
            </button>

            <p aria-live="polite" className="absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-black/40 px-4 py-1.5 text-sm font-bold tabular-nums text-white backdrop-blur-md">
              {selectedIndex + 1} / {count}
            </p>
          </div>

          {/* Phones: swipe between photos */}
          <div
            className="flex md:hidden absolute inset-0 overflow-x-auto overflow-y-hidden snap-x snap-mandatory scrollbar-none z-[105]"
            onClick={closeLightbox}
          >
            {galleryImages.map((img, i) => (
              <div
                id={`gallery-slide-${i}`}
                key={img.id}
                className="relative min-w-full h-full px-4 snap-center snap-always flex items-center justify-center"
              >
                <div className="relative w-full h-[78vh]">
                  <Image
                    src={img.src}
                    alt={img.alt}
                    fill
                    sizes="100vw"
                    className="object-contain"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
                <p className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-full bg-black/40 px-4 py-1.5 text-xs font-bold tabular-nums text-white backdrop-blur-md">
                  <ChevronLeft size={14} aria-hidden="true" className="text-white/60" />
                  {i + 1} / {count}
                  <span className="sr-only">{t('swipe')}</span>
                  <ChevronRight size={14} aria-hidden="true" className="text-white/60" />
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <Footer />
    </main>
  );
}
