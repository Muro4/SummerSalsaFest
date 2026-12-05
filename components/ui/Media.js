import Image from "next/image";

// A photo tile with one consistent radius, a slow zoom on hover and an optional caption.
export default function Media({ src, alt, sizes = "(max-width: 768px) 100vw, 50vw", caption, priority = false, className = "" }) {
  return (
    <figure className={`group relative overflow-hidden rounded-[var(--radius-media)] bg-cream-deep ${className}`}>
      <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover transition-transform duration-[1200ms] ease-[var(--ease-out-soft)] group-hover:scale-[1.04]" />
      {caption && (
        <figcaption className="absolute inset-x-0 bottom-0 p-4 md:p-6 bg-gradient-to-t from-[#2b1a2f]/70 via-[#2b1a2f]/20 to-transparent text-white translate-y-2 opacity-0 transition-all duration-500 ease-[var(--ease-out-soft)] group-hover:translate-y-0 group-hover:opacity-100">
          <span className="font-bebas tracking-wide text-2xl md:text-3xl leading-none">{caption}</span>
        </figcaption>
      )}
    </figure>
  );
}
