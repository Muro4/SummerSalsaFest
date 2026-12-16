"use client";
import { useEffect } from "react";

// Gentle scroll parallax for the home hero.
// - background: drifts down at 30% of the scroll speed, so the video lags behind the page
//   (desktop only; on phones the video just scrolls, which is lighter).
// - content: lifts slightly and fades out as the hero leaves. On phones the fade starts
//   later, so the buy button is never washed out while it is still mid-screen.
// Transforms and opacity are written straight to the elements in rAF: no re-renders.
const BG_SPEED = 0.3;
const CONTENT_LIFT = 0.12;
const FADE = { from: 0, to: 0.65 };
const FADE_PHONE = { from: 0.3, to: 0.95 };

export default function useHeroParallax(sectionRef, backgroundRef, contentRef) {
  useEffect(() => {
    const section = sectionRef.current;
    const bg = backgroundRef.current;
    const content = contentRef.current;
    if (!section || !bg || !content) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const phone = window.matchMedia("(max-width: 47.999rem)");
    let frame = null;

    const update = () => {
      frame = null;
      const height = section.offsetHeight;
      const scrolled = Math.min(Math.max(-section.getBoundingClientRect().top, 0), height);
      const progress = scrolled / height;

      bg.style.transform = phone.matches ? "" : `translate3d(0, ${scrolled * BG_SPEED}px, 0)`;
      content.style.transform = `translate3d(0, ${-scrolled * CONTENT_LIFT}px, 0)`;
      const fade = phone.matches ? FADE_PHONE : FADE;
      const faded = Math.min(Math.max((progress - fade.from) / (fade.to - fade.from), 0), 1);
      content.style.opacity = String(1 - faded);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      bg.style.transform = "";
      content.style.transform = "";
      content.style.opacity = "";
    };
  }, [sectionRef, backgroundRef, contentRef]);
}
