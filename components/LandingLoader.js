"use client";

import { useState, useEffect, useLayoutEffect, useRef } from "react";

// First-visit intro for the home page. On a pink screen the title SUMMER SALSA FEST
// drops in letter by letter, each letter in its final spot (one row, or stacked on
// phones like the hero), with a short beat between words. Then the finished title
// glides and shrinks onto the real hero title while the pink fades away.
// The page keeps its real title hidden until the loader is gone, so the swap is invisible.
//
// onReveal fires as the glide starts (the rest of the hero begins its entrance),
// onComplete when the loader is gone.

const WORDS = ["SUMMER", "SALSA", "FEST"];
const PINK = "#e84b8a";

// Timing, in ms.
const START = 150;       // pink screen alone before the first letter
const STEP = 60;         // between letters
const WORD_PAUSE = 160;  // extra beat between words
const DROP = 250;        // one letter's drop (matches .animate-drop-in)
const HOLD = 100;        // the finished title rests before it glides
const GLIDE = 650;       // glide onto the hero title

// Size + layout of the hero title, shared so the intro lands on it exactly.
// From `sm` the words sit on one line: 9.1em of letters plus two 1rem gaps. The size
// follows the screen width so the line always fits with a margin, capped at 7rem.
export const HERO_TITLE_CLASS =
  "font-modak text-[length:clamp(4.5rem,min(22vw,11svh),6rem)] sm:text-[length:min(7rem,calc(10.6vw_-_8px))] leading-[0.9] uppercase flex flex-col sm:flex-row items-center justify-center gap-0 sm:gap-4";

// When each letter drops: an even step inside a word, a beat between words.
const LETTERS = (() => {
  const out = [];
  let t = START;
  WORDS.forEach((word, w) => {
    if (w > 0) t += WORD_PAUSE;
    word.split("").forEach((char, i) => {
      out.push({ word: w, char, at: t, key: `${w}-${i}` });
      t += STEP;
    });
  });
  return out;
})();
const EXIT_AT = LETTERS[LETTERS.length - 1].at + DROP + HOLD;

export default function LandingLoader({ onReveal, onComplete, titleRef }) {
  const [phase, setPhase] = useState("typing"); // typing | exit | done
  const lockRef = useRef(null);
  const scaleRef = useRef(1);

  const revealRef = useRef(onReveal);
  const completeRef = useRef(onComplete);
  useEffect(() => {
    revealRef.current = onReveal;
    completeRef.current = onComplete;
  });

  useEffect(() => {
    const timers = [];
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    document.body.style.overflow = "hidden";

    at(EXIT_AT, () => {
      setPhase("exit");
      revealRef.current?.();
    });
    at(EXIT_AT + GLIDE, () => {
      document.body.style.overflow = "";
      setPhase("done");
      completeRef.current?.();
    });

    return () => {
      timers.forEach(clearTimeout);
      document.body.style.overflow = "";
    };
  }, []);

  // Before the first paint:
  // - show the title a bit bigger than the hero's, centred;
  // - put each dropping letter exactly where it sits in the plain, kerned word underneath,
  //   so the finished title is letter-for-letter the hero title (no shift at the swap).
  // Done again once the fonts are in, in case Modak was still loading.
  useLayoutEffect(() => {
    const el = lockRef.current;
    if (!el) return;
    const fit = () => {
      el.style.transform = "none";
      el.querySelectorAll("[data-word]").forEach((wordEl) => {
        const text = wordEl.firstChild;
        const left = wordEl.getBoundingClientRect().left;
        const range = document.createRange();
        wordEl.querySelectorAll("[data-letter]").forEach((letterEl, i) => {
          range.setStart(text, i);
          range.setEnd(text, i + 1);
          letterEl.style.left = `${range.getBoundingClientRect().left - left}px`;
        });
      });
      const r = el.getBoundingClientRect();
      const k = Math.min(1.3, (window.innerWidth * 0.9) / r.width, (window.innerHeight * 0.8) / r.height);
      scaleRef.current = k;
      el.style.transform = `scale(${k})`;
    };
    fit();
    let live = true;
    // (Skipped once the glide has started: it sets a transition.)
    document.fonts?.ready.then(() => { if (live && !el.style.transition) fit(); });
    return () => { live = false; };
  }, []);

  // Glide: move and shrink the title onto the hero's.
  useLayoutEffect(() => {
    if (phase !== "exit") return;
    const el = lockRef.current;
    const target = titleRef?.current?.getBoundingClientRect();
    if (!el || !target) return;
    const r = el.getBoundingClientRect(); // scaled by k around its centre
    const dx = target.left + target.width / 2 - (r.left + r.width / 2);
    const dy = target.top + target.height / 2 - (r.top + r.height / 2);
    const s = target.width / (r.width / scaleRef.current);
    el.style.transition = `transform ${GLIDE - 50}ms cubic-bezier(0.4, 0, 0.2, 1)`;
    el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${s})`;
  }, [phase, titleRef]);

  if (phase === "done") return null;
  const exiting = phase === "exit";

  // Each word is its plain text (laid out and kerned exactly like the hero title), kept
  // invisible while its letters drop in on top of it. For the glide the letters go and
  // the plain text shows: same pixels, so nothing moves.
  return (
    <div aria-hidden="true" className="fixed inset-0 z-[9999] flex items-center justify-center pointer-events-none">
      <div
        className="absolute inset-0 pointer-events-auto"
        style={{
          backgroundColor: PINK,
          opacity: exiting ? 0 : 1,
          transition: `opacity ${GLIDE - 100}ms cubic-bezier(0.45, 0, 0.55, 1)`,
        }}
      />
      <div ref={lockRef} lang="en" className={`relative text-white will-change-transform ${HERO_TITLE_CLASS}`}>
        {WORDS.map((word, w) => (
          <span key={word} data-word className={`relative ${exiting ? "" : "text-transparent"}`}>
            {word}
            {!exiting &&
              LETTERS.filter((letter) => letter.word === w).map((letter) => (
                <span
                  key={letter.key}
                  data-letter
                  className="absolute top-0 left-0 text-white animate-drop-in"
                  style={{ animationDelay: `${letter.at}ms` }}
                >
                  {letter.char}
                </span>
              ))}
          </span>
        ))}
      </div>
    </div>
  );
}
