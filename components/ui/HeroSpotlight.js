"use client";
import { useEffect, useRef } from "react";

// Cursor light for the home hero (desktop mouse only, off for reduced motion).
// Lives inside the hero's background layer, so everything it draws sits under the text.
// - a soft light that follows the mouse with a gentle ease
// - a lingering trail along the path: pink when fresh, turning mint as it fades (~1s)
// - wakes up the title: letters near the light glow brighter (.hero-glow-cursor layers)
// All work happens in one rAF loop that stops when nothing is moving: no re-renders.
const EASE = 0.18;        // 0..1, higher = follows more closely
const TRAIL_LIFE = 1000;  // ms a trail point lives
const TRAIL_GAP = 12;     // px between trail points
const TRAIL_SIZE = 150;   // px diameter of a fresh trail point

function makeSprite(rgb) {
  const c = document.createElement("canvas");
  c.width = c.height = TRAIL_SIZE;
  const g = c.getContext("2d");
  const r = TRAIL_SIZE / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, `rgba(${rgb}, 0.22)`);
  grad.addColorStop(0.4, `rgba(${rgb}, 0.09)`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, TRAIL_SIZE, TRAIL_SIZE);
  return c;
}

export default function HeroSpotlight() {
  const lightRef = useRef(null);
  const trailRef = useRef(null);

  useEffect(() => {
    const light = lightRef.current;
    const canvas = trailRef.current;
    const bg = light?.parentElement;
    const section = bg?.closest("section");
    if (!light || !canvas || !section) return;

    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!finePointer || reducedMotion) return;

    const glows = [...section.querySelectorAll(".hero-glow-cursor")];
    const ctx = canvas.getContext("2d");
    const pink = makeSprite("255, 61, 139");
    const mint = makeSprite("94, 242, 208");

    const sizeCanvas = () => {
      canvas.width = bg.clientWidth;
      canvas.height = bg.clientHeight;
    };
    sizeCanvas();
    const resizeObserver = new ResizeObserver(sizeCanvas);
    resizeObserver.observe(bg);

    const target = { x: 0, y: 0 }; // mouse, in viewport coords
    const pos = { x: 0, y: 0 };    // eased light position, in viewport coords
    let points = [];               // trail, in background-layer coords
    let last = null;               // last trail point laid down
    let on = false;
    let frame = null;

    const setOn = (value) => {
      on = value;
      const flag = String(value);
      light.dataset.on = flag;
      glows.forEach((g) => { g.dataset.on = flag; });
    };

    const tick = (now) => {
      frame = null;
      const dx = target.x - pos.x;
      const dy = target.y - pos.y;
      if (on) {
        pos.x += dx * EASE;
        pos.y += dy * EASE;
      }

      // Read layout first, then write.
      const bgRect = bg.getBoundingClientRect();
      const glowRects = glows.map((g) => g.getBoundingClientRect());
      const x = pos.x - bgRect.left;
      const y = pos.y - bgRect.top;

      light.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      glows.forEach((g, i) => {
        g.style.setProperty("--cx", `${pos.x - glowRects[i].left}px`);
        g.style.setProperty("--cy", `${pos.y - glowRects[i].top}px`);
      });

      // Lay trail points evenly along the path since the last frame.
      if (on) {
        if (!last) last = { x, y };
        const dist = Math.hypot(x - last.x, y - last.y);
        if (dist >= TRAIL_GAP) {
          const steps = Math.floor(dist / TRAIL_GAP);
          for (let k = 1; k <= steps; k++) {
            points.push({ x: last.x + ((x - last.x) * k) / steps, y: last.y + ((y - last.y) * k) / steps, t: now });
          }
          last = { x, y };
        }
      }

      // Draw the trail: each point shrinks and fades, cross-fading pink -> mint with age.
      points = points.filter((p) => now - p.t < TRAIL_LIFE);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of points) {
        const age = (now - p.t) / TRAIL_LIFE;
        const fade = (1 - age) * (1 - age);
        const size = TRAIL_SIZE * (1 - age * 0.45);
        const left = p.x - size / 2;
        const top = p.y - size / 2;
        ctx.globalAlpha = fade * (1 - age);
        ctx.drawImage(pink, left, top, size, size);
        ctx.globalAlpha = fade * age;
        ctx.drawImage(mint, left, top, size, size);
      }
      ctx.globalAlpha = 1;

      const moving = on && Math.abs(dx) + Math.abs(dy) > 0.5;
      if (moving || points.length) frame = requestAnimationFrame(tick);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const onMove = (e) => {
      if (e.pointerType !== "mouse") return;
      target.x = e.clientX;
      target.y = e.clientY;

      // Over the buy button: its inner highlight follows the cursor.
      const cta = e.target.closest?.(".hero-cta");
      if (cta) {
        const r = cta.getBoundingClientRect();
        cta.style.setProperty("--mx", `${e.clientX - r.left}px`);
        cta.style.setProperty("--my", `${e.clientY - r.top}px`);
      }

      if (!on) {
        // Entering: start the light right under the cursor instead of sliding in.
        pos.x = target.x;
        pos.y = target.y;
        last = null;
        setOn(true);
      }
      schedule();
    };

    const onLeave = () => {
      setOn(false);
      last = null;
      schedule(); // let the trail finish fading
    };

    const onScroll = () => {
      if (on) schedule(); // the title moves with the parallax: keep its glow under the light
    };

    section.addEventListener("pointermove", onMove);
    section.addEventListener("pointerleave", onLeave);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      section.removeEventListener("pointermove", onMove);
      section.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      resizeObserver.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <canvas ref={trailRef} aria-hidden="true" className="hero-trail" />
      <div ref={lightRef} aria-hidden="true" data-on="false" className="hero-spotlight" />
    </>
  );
}
