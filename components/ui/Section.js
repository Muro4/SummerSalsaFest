import Reveal from "@/components/ui/Reveal";

const TONES = {
  cream: "bg-cream",
  deep: "bg-cream-deep",
  blush: "bg-blush",
  mint: "bg-mint-soft",
};

// A page section with the shared rhythm: optional eyebrow, title and lede, then content.
export default function Section({ id, tone = "cream", eyebrow, title, lede, align = "left", className = "", innerClassName = "", children }) {
  const centered = align === "center";
  return (
    <section id={id} className={`section-y ${TONES[tone] || TONES.cream} ${className}`}>
      <div className={`container-page ${innerClassName}`}>
        {(eyebrow || title || lede) && (
          <Reveal className={`mb-12 md:mb-16 max-w-3xl ${centered ? "mx-auto text-center" : ""}`}>
            {eyebrow && <p className="eyebrow mb-4">{eyebrow}</p>}
            {title && <h2 className="display-lg text-ink">{title}</h2>}
            {lede && <p className="lede mt-6">{lede}</p>}
          </Reveal>
        )}
        {children}
      </div>
    </section>
  );
}
