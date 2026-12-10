"use client";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "@/routing";

// Shared reading layout for the legal documents (terms, privacy policy).
// Content is plain data from the message files, so both languages share one structure:
//   sections: [{ id, title, blocks: [{ p } | { ul: [] } | { note } | { records: [{ title, fields: [[label, value]] }] }] }]
// Paragraphs are numbered 1.1, 1.2 ... so clauses can be cited. Inline markup in any string:
//   **bold** and [label](href) where href is "/page", "/page#anchor", "#anchor", "mailto:" or "https://".

const LINK = "rounded-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 transition-colors hover:decoration-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-salsa-pink";
const GUTTER = "grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[3rem_minmax(0,1fr)]";
const INDENT = "pl-[2.75rem] sm:pl-[3.25rem]";

function InlineLink({ label, href }) {
  if (href.startsWith("/")) {
    const [pathname, hash] = href.split("#");
    return <Link href={hash ? { pathname, hash } : pathname} className={LINK}>{label}</Link>;
  }
  const external = /^https?:/.test(href);
  return <a href={href} className={LINK} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{label}</a>;
}

function Inline({ text }) {
  const parts = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  let match;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(match[1]
      ? <strong key={match.index} className="font-semibold text-slate-900">{match[1]}</strong>
      : <InlineLink key={match.index} label={match[2]} href={match[3]} />);
    last = pattern.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

// A list of records (purposes, recipients): a title with labelled facts underneath.
function Records({ records }) {
  return (
    <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {records.map(record => (
        <li key={record.title} className="flex flex-col gap-3 p-4 sm:p-5">
          <h3 className="text-sm font-bold text-slate-900">{record.title}</h3>
          <dl className={`grid gap-x-6 gap-y-3 ${record.fields.length > 2 ? "md:grid-cols-3" : record.fields.length === 2 ? "md:grid-cols-2" : ""}`}>
            {record.fields.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
                <dd className="mt-1 text-sm leading-6 text-slate-700"><Inline text={value} /></dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}

function Block({ block, number }) {
  if (block.p) {
    return (
      <div className={GUTTER}>
        <span className="pt-[3px] text-sm font-medium tabular-nums text-slate-400">{number}</span>
        <p className="text-base leading-7 text-slate-700"><Inline text={block.p} /></p>
      </div>
    );
  }
  if (block.ul) {
    return (
      <ul className="flex list-outside list-disc flex-col gap-2 pl-[4.25rem] text-base leading-7 text-slate-700 marker:text-slate-400 sm:pl-[4.75rem]">
        {block.ul.map(item => <li key={item}><Inline text={item} /></li>)}
      </ul>
    );
  }
  if (block.note) {
    return (
      <p className={`${INDENT}`}>
        <span className="block rounded-xl border border-slate-300 bg-slate-100 p-4 text-sm font-medium leading-6 text-slate-800"><Inline text={block.note} /></span>
      </p>
    );
  }
  return <Records records={block.records} />;
}

function Contents({ sections, activeId, label, onNavigate }) {
  return (
    <nav aria-label={label}>
      <ol className="flex flex-col gap-0.5">
        {sections.map((section, index) => {
          const active = section.id === activeId;
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`} onClick={onNavigate} aria-current={active ? "location" : undefined}
                className={`flex gap-2 rounded-lg px-3 py-1.5 text-sm leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-salsa-pink ${active ? "bg-slate-200/70 font-semibold text-slate-900" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
              >
                <span className="w-5 shrink-0 tabular-nums text-slate-400">{index + 1}.</span>
                <span>{section.title}</span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default function LegalDocument({ title, lede, updatedLabel, updated, summaryTitle, summary, summaryNote, contentsLabel, relatedLabel, related, sections }) {
  const [activeId, setActiveId] = useState(sections[0]?.id);
  const [menuOpen, setMenuOpen] = useState(false);
  const ids = sections.map(section => section.id).join("|");

  // Highlights the section being read in the contents.
  useEffect(() => {
    const elements = ids.split("|").map(id => document.getElementById(id)).filter(Boolean);
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActiveId(visible[0].target.id);
    }, { rootMargin: "-12% 0px -78% 0px" });
    elements.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [ids]);

  return (
    <div className="font-montserrat text-slate-700 selection:bg-pink-100">
      <header className="pt-32 pb-6 md:pt-40 md:pb-8">
        <div className="mx-auto max-w-6xl px-4 md:px-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
            <h1 className="max-w-3xl text-balance text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">{title}</h1>
            <p className="mt-5 max-w-2xl text-pretty text-base leading-8 text-slate-600 sm:text-lg">{lede}</p>
            <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm text-slate-600">
              <p><span className="font-semibold text-slate-900">{updatedLabel}:</span> {updated}</p>
              <nav aria-label={relatedLabel} className="flex flex-wrap items-center gap-x-5 gap-y-1">
                <span className="font-semibold text-slate-900">{relatedLabel}:</span>
                {related.map(item => <Link key={item.href} href={item.href} className={LINK}>{item.label}</Link>)}
              </nav>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 pb-24 md:px-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6">
        <aside className="mb-6 lg:mb-0">
          <details open={menuOpen} onToggle={event => setMenuOpen(event.currentTarget.open)} className="group rounded-xl border border-slate-200 bg-white lg:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-salsa-pink [&::-webkit-details-marker]:hidden">
              {contentsLabel}
              <ChevronDown size={16} aria-hidden="true" className="text-slate-500 transition-transform group-open:rotate-180" />
            </summary>
            <div className="border-t border-slate-200 p-2">
              <Contents sections={sections} activeId={activeId} label={contentsLabel} onNavigate={() => setMenuOpen(false)} />
            </div>
          </details>
          <div className="sticky top-28 hidden max-h-[calc(100vh-8rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 lg:block">
            <p className="mb-3 px-3 pt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{contentsLabel}</p>
            <Contents sections={sections} activeId={activeId} label={contentsLabel} />
          </div>
        </aside>

        <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 [&>*]:max-w-3xl">
          <section aria-label={summaryTitle} className="rounded-xl bg-slate-50 p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900">{summaryTitle}</h2>
            <ul className="mt-3 flex list-outside list-disc flex-col gap-2 pl-5 text-sm leading-6 text-slate-700 marker:text-slate-400">
              {summary.map(item => <li key={item}><Inline text={item} /></li>)}
            </ul>
            <p className="mt-4 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">{summaryNote}</p>
          </section>

          {sections.map((section, index) => {
            let clause = 0;
            return (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="mt-12 scroll-mt-28 border-t border-slate-200 pt-10">
                <h2 id={`${section.id}-title`} className="flex gap-3 text-xl font-bold leading-snug tracking-tight text-slate-900 sm:text-2xl">
                  <span className="tabular-nums text-slate-400">{index + 1}.</span>
                  <span className="text-balance">{section.title}</span>
                </h2>
                <div className="mt-6 flex flex-col gap-4">
                  {section.blocks.map((block, position) => {
                    if (block.p) clause += 1;
                    return <Block key={position} block={block} number={`${index + 1}.${clause}`} />;
                  })}
                </div>
              </section>
            );
          })}
        </article>
      </div>
    </div>
  );
}
