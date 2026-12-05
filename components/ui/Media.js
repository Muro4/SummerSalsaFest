import Image from "next/image";

// A photo tile with one consistent radius, a slow zoom on hover and an optional caption.
export default function Media({ src, alt, sizes = "(max-width: 768px) 100vw, 50vw", caption, priority = false, className = "" }) {
  return (
    <figure className={`group relative overflow-hidden rounded-[var(--radius-media)] bg-slate-100 ${className}`}>
      <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="motion-zoom object-cover transition-transform duration-[1200ms] ease-[var(--ease-out-soft)] group-hover:scale-[1.04]" />
      {caption && (
        <figcaption className="absolute inset-x-0 bottom-0 p-4 md:p-6 bg-gradient-to-t from-slate-900/70 via-slate-900/20 to-transparent text-white transition-all duration-500 ease-[var(--ease-out-soft)] md:translate-y-2 md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100">
          <span className="font-bebas tracking-wide text-2xl md:text-3xl leading-none">{caption}</span>
        </figcaption>
      )}
    </figure>
  );
}
