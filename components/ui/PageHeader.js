// The title block at the top of every inner page: one spacing rhythm and two title voices.
// display: the festival's Modak lettering, for marketing pages (Artists, Gallery, Tickets...).
// Without it: Bebas, for utility and legal pages. Bulgarian Modak falls back to Bebas (see globals.css).
export default function PageHeader({ title, lede, display = false, align = "center", children, className = "" }) {
  const centered = align === "center";
  const titleClass = display
    ? "font-modak text-[3.5rem] sm:text-7xl md:text-8xl leading-[0.95]"
    : "font-bebas text-5xl sm:text-6xl md:text-7xl leading-[0.95] tracking-wide";

  return (
    <header className={`pt-32 md:pt-40 pb-10 md:pb-14 ${className}`}>
      {/* Left-aligned headers line up with the page's wide content column (max-w-7xl mx-auto px-4 md:px-6). */}
      <div className={centered ? "max-w-4xl mx-auto px-4 md:px-6 text-center" : "max-w-7xl mx-auto px-4 md:px-6"}>
        <h1 className={`${titleClass} uppercase text-slate-900 text-balance`}>{title}</h1>
        {lede && (
          <p className={`mt-5 md:mt-6 max-w-2xl text-lg md:text-xl leading-relaxed text-slate-600 text-pretty ${centered ? "mx-auto" : ""}`}>
            {lede}
          </p>
        )}
        {children && <div className="mt-8 md:mt-10">{children}</div>}
      </div>
    </header>
  );
}
