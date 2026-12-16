"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Button from "@/components/Button";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { useTranslations } from 'next-intl';
import { Link } from "@/routing";
import LandingLoader, { HERO_TITLE_CLASS } from "@/components/LandingLoader";
import Media from "@/components/ui/Media";
import Reveal from "@/components/ui/Reveal";
import HeroSpotlight from "@/components/ui/HeroSpotlight";
import useHeroParallax from "@/lib/useHeroParallax";
import { getActiveFestivalYear } from "@/lib/utils";

const FEATURE_PHOTOS = ["/images/16.jpg", "/images/12.jpg", "/images/6.jpg"];

// Size of the floating photo card, used to keep it inside the viewport.
const CARD_W = 288;
const CARD_H = 340;
const CURSOR_GAP = 28;

// Hero title. `at` is where each word starts, counted in letters (plus one per word gap),
// so the calm glow's travel continues from one word into the next. `x` is the same
// thing measured in the Modak font (em), so the one-off ignite sweep crosses the whole
// title as one light at one speed (globals.css, .hero-glow-ignite).
const TITLE_WORDS = [
  { word: "SUMMER", at: 0, x: "0em" },
  { word: "SALSA", at: 7, x: "3.95em" },
  { word: "FEST", at: 13, x: "7.1em" },
];

// When the title's one-off bright "ignite" sweep starts, counted from the moment the
// hero starts its entrance. After the intro it waits for the gliding title to land.
const IGNITE_DELAY = { intro: "0.6s", none: "0.45s" };

export default function Home() {
  const t = useTranslations('Index');

  const [showLoader, setShowLoader] = useState(false);
  const [introPlayed, setIntroPlayed] = useState(false);
  // The hero's entrance (fade-ins, title glow) waits while the intro covers it.
  const [heroWaiting, setHeroWaiting] = useState(true);
  const [festivalYear, setFestivalYear] = useState(2026);
  const [editionNumber, setEditionNumber] = useState(15);
  const [activeFeature, setActiveFeature] = useState(null);

  const videoRef = useRef(null);
  const titleRef = useRef(null);
  const heroRef = useRef(null);
  const heroBgRef = useRef(null);
  const heroContentRef = useRef(null);
  useHeroParallax(heroRef, heroBgRef, heroContentRef);

  // Floating photo card: position lives in refs and is eased in rAF, so mouse moves don't re-render.
  const cardRef = useRef(null);
  const target = useRef({ x: 0, y: 0 });
  const pos = useRef({ x: 0, y: 0 });
  const frame = useRef(null);
  const placed = useRef(false);

  const features = [
    { title: t('features.artistsTitle'), desc: t('features.artistsDesc'), photo: FEATURE_PHOTOS[0] },
    { title: t('features.beachTitle'), desc: t('features.beachDesc'), photo: FEATURE_PHOTOS[1] },
    { title: t('features.communityTitle'), desc: t('features.communityDesc'), photo: FEATURE_PHOTOS[2] }
  ];

  useEffect(() => {
    const calculatedYear = getActiveFestivalYear();
    setFestivalYear(calculatedYear);
    setEditionNumber(calculatedYear - 2011);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) videoRef.current?.pause();

    const hasSeenLoader = sessionStorage.getItem("hasSeenSalsaLoader");
    if (!reducedMotion && !hasSeenLoader) {
      setIntroPlayed(true);
      setShowLoader(true);
    } else {
      setHeroWaiting(false);
    }

    return () => cancelAnimationFrame(frame.current);
  }, []);

  const handleLoaderReveal = useCallback(() => setHeroWaiting(false), []);

  const handleLoaderComplete = useCallback(() => {
    setShowLoader(false);
    setHeroWaiting(false);
    sessionStorage.setItem("hasSeenSalsaLoader", "true");
  }, []);

  // The intro glides its own copy of the title into place: the real one stays hidden
  // until then and appears without its own fade.
  const titleEntrance = introPlayed ? (showLoader ? "opacity-0" : "") : "animate-fade-in delay-100";

  const paintCard = () => {
    if (cardRef.current) cardRef.current.style.transform = `translate3d(${pos.current.x}px, ${pos.current.y}px, 0)`;
  };

  const tick = () => {
    const dx = target.current.x - pos.current.x;
    const dy = target.current.y - pos.current.y;
    pos.current.x += dx * 0.2;
    pos.current.y += dy * 0.2;
    paintCard();
    frame.current = Math.abs(dx) + Math.abs(dy) > 0.5 ? requestAnimationFrame(tick) : null;
  };

  const moveCardTo = (x, y, snap = false) => {
    target.current = {
      x: Math.max(16, Math.min(x, window.innerWidth - CARD_W - 16)),
      y: Math.max(16, Math.min(y, window.innerHeight - CARD_H - 16)),
    };
    if (snap || !placed.current) {
      pos.current = { ...target.current };
      placed.current = true;
      paintCard();
      return;
    }
    if (!frame.current) frame.current = requestAnimationFrame(tick);
  };

  const handlePointerMove = (e) => {
    if (e.pointerType !== "mouse") return;
    moveCardTo(e.clientX + CURSOR_GAP, e.clientY + CURSOR_GAP);
  };

  const handleFeatureLeave = () => {
    setActiveFeature(null);
    placed.current = false;
  };

  // Keyboard focus has no cursor: park the card beside the focused line.
  const handleFeatureFocus = (i, e) => {
    if (!e.currentTarget.matches(":focus-visible")) return;
    setActiveFeature(i);
    const rect = e.currentTarget.getBoundingClientRect();
    moveCardTo(rect.left + rect.width * 0.7, rect.top + rect.height / 2 - CARD_H / 2, true);
  };

  // Touch devices have no hover, so a tap opens and closes the line's panel.
  const handleFeatureClick = (i) => {
    if (window.matchMedia("(hover: hover)").matches) return;
    setActiveFeature(activeFeature === i ? null : i);
  };

  const shownFeature = activeFeature ?? 0;

  return (
    <main className="min-h-screen bg-white font-montserrat overflow-x-hidden">
      {showLoader && (
        <LandingLoader
          titleRef={titleRef}
          onReveal={handleLoaderReveal}
          onComplete={handleLoaderComplete}
        />
      )}

      <Navbar />

      {/* 1. HERO */}
      <section ref={heroRef} data-intro={heroWaiting ? "waiting" : "go"} className="relative flex flex-col items-center overflow-hidden justify-center min-h-[100svh] md:min-h-[calc(100vh+120px)]">
        <div ref={heroBgRef} className="absolute inset-0 z-0 bg-slate-900 overflow-hidden will-change-transform">
          <video
            ref={videoRef}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            poster="/images/3.jpg"
            aria-hidden="true"
            className="absolute top-0 left-0 w-full h-full object-cover object-center pointer-events-none"
          >
            <source src="/videos/HeroVideo.mp4" type="video/mp4" />
          </video>
          {/* Pink/teal colour grade, blended into the video */}
          <div aria-hidden="true" className="hero-grade absolute inset-0 z-10" />
          <div
            className="absolute inset-0 z-10"
            style={{ backgroundImage: "linear-gradient(to bottom, rgba(0, 14, 36, 0.8) 0%, rgba(0, 11, 36, 0.4) 50%, rgba(0, 11, 36, 0.6) 100%)" }}
          />
          {/* Soft pool of shade behind the title, so the glow reads over bright video frames */}
          <div
            className="absolute inset-0 z-10"
            style={{ backgroundImage: "radial-gradient(ellipse 70% 45% at 50% 45%, rgba(0, 11, 36, 0.45) 0%, transparent 65%)" }}
          />
          <HeroSpotlight />
        </div>

        <div className="relative z-10 w-full flex-grow flex flex-col items-center justify-center px-4 md:px-0 pt-28 md:pt-20 pb-16 md:pb-44">
          <div ref={heroContentRef} className="text-salsa-white max-w-6xl flex flex-col items-center w-full text-center will-change-transform">
            <h1
              ref={titleRef}
              lang="en"
              className={`${HERO_TITLE_CLASS} isolate mb-8 md:mb-10 ${titleEntrance}`}
              style={{ "--ignite-delay": IGNITE_DELAY[introPlayed ? "intro" : "none"] }}
            >
              {TITLE_WORDS.map(({ word, at, x }) => (
                <span key={word} data-text={word} className="hero-glow" style={{ "--at": at, "--x": x }}>
                  {/* One bright sweep as the hero arrives, before the calm glow takes over */}
                  <span aria-hidden="true" data-text={word} className="hero-glow-ignite" />
                  {/* Brighter glow that wakes up around the cursor (driven by HeroSpotlight) */}
                  <span aria-hidden="true" data-text={word} className="hero-glow-cursor" />
                  {word}
                </span>
              ))}
            </h1>

            <div className="animate-fade-in delay-300 flex flex-col items-center gap-3 mb-12 md:mb-14">
              <p className="flex flex-col sm:flex-row items-center gap-2 sm:gap-5 font-bebas text-4xl md:text-5xl leading-none tracking-wide text-white">
                <span>{t('hero.date')} {festivalYear}</span>
                <span aria-hidden="true" className="w-8 h-[2px] sm:w-[2px] sm:h-8 bg-salsa-pink rounded-full" />
                <span className="uppercase">{t('hero.location')}</span>
              </p>
              <p className="text-sm md:text-base font-semibold text-white/75">
                {t('hero.edition', { ordinal: editionNumber })}
                <span aria-hidden="true" className="mx-2 text-salsa-pink">•</span>
                {t('hero.venue')}
              </p>
            </div>

            <div className="animate-fade-in delay-500 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-8 w-full sm:w-auto">
              <Button href="/tickets" variant="primary" size="lg" className="hero-cta w-full max-w-[280px] sm:w-64">
                {t('hero.buyBtn')}
              </Button>
              <Link
                href="/info"
                className="hero-link group inline-flex items-center gap-2 py-4 px-2 text-sm font-black uppercase tracking-widest text-white/85 hover:text-white transition-colors outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 rounded-lg"
              >
                {t('hero.learnBtn')}
                <ArrowRight size={18} className="text-salsa-pink transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
            </div>
          </div>
        </div>

        <div className="absolute -bottom-[1px] left-0 w-full z-20 leading-[0]">
          <svg className="w-full h-10 sm:h-16 md:h-24 block" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0,60 C300,120 900,0 1200,60 L1200,120 L0,120 Z" className="fill-white"></path>
          </svg>
        </div>
      </section>

      {/* 2. KINETIC FEATURE LIST */}
      <section id="info" className="relative bg-white pt-16 pb-20 md:pt-24 md:pb-32 px-4 md:px-6">
        {/* Floating photo card (desktop, follows the cursor) */}
        <div
          ref={cardRef}
          aria-hidden="true"
          className="hidden md:block pointer-events-none fixed left-0 top-0 z-50 will-change-transform"
          style={{ width: CARD_W }}
        >
          <div
            className={`origin-top-left rounded-[1.25rem] bg-white p-2.5 shadow-[0_28px_60px_-20px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/5 transition-[opacity,transform] duration-300 ease-[var(--ease-out-soft)] ${
              activeFeature !== null ? "opacity-100 scale-100 -rotate-2" : "opacity-0 scale-90 -rotate-6"
            }`}
          >
            <div className="relative aspect-[4/3] overflow-hidden rounded-[0.875rem] bg-slate-100">
              {features.map((item, i) => (
                <Image
                  key={item.photo}
                  src={item.photo}
                  alt=""
                  fill
                  sizes={`${CARD_W}px`}
                  className={`object-cover transition-opacity duration-300 ${shownFeature === i ? "opacity-100" : "opacity-0"}`}
                />
              ))}
            </div>
            <div className="px-2 pt-4 pb-2">
              <p className="font-bebas text-2xl leading-none tracking-wide text-slate-900">{features[shownFeature].title}</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{features[shownFeature].desc}</p>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto">
          <h2 className="mb-8 md:mb-12 text-center font-bebas text-3xl md:text-4xl tracking-wide text-slate-900">
            {t('features.subheading')}
          </h2>

          <ul className="border-t border-slate-200" onPointerMove={handlePointerMove} onPointerLeave={handleFeatureLeave}>
            {features.map((item, i) => {
              const isActive = activeFeature === i;
              const isDimmed = activeFeature !== null && !isActive;
              return (
                <li key={i} className="border-b border-slate-200">
                  <button
                    type="button"
                    aria-expanded={isActive}
                    aria-controls={`feature-panel-${i}`}
                    onPointerEnter={(e) => { if (e.pointerType === "mouse") setActiveFeature(i); }}
                    onFocus={(e) => handleFeatureFocus(i, e)}
                    onBlur={handleFeatureLeave}
                    onClick={() => handleFeatureClick(i)}
                    className="block w-full py-3 md:py-4 text-center outline-none rounded-xl focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-4"
                  >
                    <span
                      className={`block font-bebas text-[11vw] sm:text-[9vw] md:text-[7vw] whitespace-nowrap leading-[0.9] transition-[color,-webkit-text-stroke-color] duration-300 ${
                        isActive
                          ? "text-salsa-pink [-webkit-text-stroke:0px]"
                          : `text-transparent [-webkit-text-stroke-width:1px] md:[-webkit-text-stroke-width:2px] ${isDimmed ? "[-webkit-text-stroke-color:#cbd5e1]" : "[-webkit-text-stroke-color:#94a3b8]"}`
                      }`}
                    >
                      {item.title}
                    </span>
                  </button>

                  {/* Touch panel: photo and description under the tapped line */}
                  <div
                    id={`feature-panel-${i}`}
                    className={`md:hidden grid transition-[grid-template-rows,opacity] duration-500 ease-[var(--ease-out-soft)] ${
                      isActive ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="flex items-center gap-4 px-2 pt-2 pb-6 text-left">
                        <div className="relative w-28 shrink-0 aspect-[4/5] overflow-hidden rounded-xl bg-slate-100 -rotate-2 shadow-[0_12px_24px_-12px_rgba(15,23,42,0.45)]">
                          <Image src={item.photo} alt="" fill sizes="112px" className="object-cover" />
                        </div>
                        <p className="text-sm leading-relaxed text-slate-600">{item.desc}</p>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* 3. GALLERY */}
      <section id="gallery" className="pb-20 md:pb-28 px-4 md:px-6">
        <div className="max-w-7xl mx-auto">
          <Reveal className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 mb-8 md:mb-10">
            <h2 className="font-bebas text-5xl md:text-7xl leading-[0.9] text-slate-900">{t('gallery.title')}</h2>
            <Link
              href="/gallery"
              className="group inline-flex items-center gap-2 pb-1 text-xs md:text-sm font-black uppercase tracking-widest text-slate-900 hover:text-salsa-pink transition-colors outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-4 rounded-md"
            >
              {t('gallery.viewAll')}
              <ArrowRight size={18} className="text-salsa-pink transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
          </Reveal>

          <Reveal className="grid grid-cols-2 md:grid-cols-4 grid-flow-row-dense auto-rows-[150px] sm:auto-rows-[200px] md:auto-rows-[220px] lg:auto-rows-[250px] gap-3 md:gap-4">
            <Media src="/images/3.jpg" alt="A couple dancing salsa under the trees while the crowd films them" sizes="(max-width: 768px) 100vw, 50vw" className="col-span-2 row-span-2" />
            <Media src="/images/4.jpg" alt="Two instructors leading a workshop in the university courtyard" sizes="(max-width: 768px) 100vw, 50vw" className="col-span-2" />
            <Media src="/images/5.jpg" alt="A full workshop class seen from the balcony above" sizes="(max-width: 768px) 50vw, 25vw" />
            <Media src="/images/9.jpg" alt="A couple laughing mid-turn at an evening party" sizes="(max-width: 768px) 50vw, 25vw" className="row-span-2 [&_img]:object-[60%_center]" />
            <Media src="/images/7.jpg" alt="Dancers clapping along at an outdoor class" sizes="(max-width: 768px) 100vw, 50vw" className="col-span-2" />
            <Media src="/images/15.jpg" alt="Dancing under the canopy at the beach party" sizes="(max-width: 768px) 50vw, 25vw" />
          </Reveal>
        </div>
      </section>

      {/* 4. CALL TO ACTION */}
      <section className="relative overflow-hidden bg-salsa-mint/50 px-4 md:px-6 py-20 md:py-28 text-slate-900">
        <span
          aria-hidden="true"
          className="pointer-events-none select-none absolute right-[-0.04em] bottom-[-0.2em] font-bebas leading-none text-[42vw] md:text-[24vw] text-transparent [-webkit-text-stroke:2px_rgba(15,118,110,0.22)]"
        >
          {festivalYear}
        </span>

        <div className="relative max-w-7xl mx-auto grid gap-10 md:grid-cols-[1.15fr_1fr] md:items-end">
          <div>
            <h2 className="font-bebas tracking-wide text-6xl md:text-8xl leading-[0.9]">{t('cta.title')}</h2>
            <p className="mt-5 md:mt-6 max-w-md text-lg md:text-xl font-medium leading-relaxed text-slate-700">
              {t('cta.desc')}
            </p>
          </div>

          <div className="flex flex-col gap-6 md:items-end">
            <p className="font-bebas text-3xl md:text-4xl leading-none tracking-wide">
              {t('hero.date')} {festivalYear}
              <span aria-hidden="true" className="mx-3 text-salsa-pink">•</span>
              <span className="uppercase">{t('hero.location')}</span>
            </p>
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
              <Button href="/tickets" variant="primary" size="lg" className="w-full sm:w-auto sm:min-w-56">
                {t('hero.buyBtn')}
              </Button>
              <Button href="/contact" variant="outline" size="lg" className="w-full sm:w-auto sm:min-w-56 border-slate-900 text-slate-900 hover:bg-slate-900 hover:text-white">
                {t('cta.contactBtn')}
              </Button>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
