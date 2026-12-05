"use client";
import { useRef } from "react";

// Pill tabs used across the site (Info days, Artists categories). A real tablist: arrow keys, Home and End move between tabs.
// items: [{ key, label }]. The panel they control gets id={panelId} and aria-labelledby={`${panelId}-tab-${selected}`}.
export default function Tabs({ items, selected, onSelect, label, panelId, className = "" }) {
  const refs = useRef([]);
  const onKeyDown = (e, i) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const next = step ? (i + step + items.length) % items.length : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    onSelect(items[next].key);
    refs.current[next]?.focus();
  };

  return (
    <div role="tablist" aria-label={label} className={`-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto scrollbar-none pb-1 ${className}`}>
      {items.map((item, i) => {
        const isSelected = selected === item.key;
        return (
          <button
            key={item.key}
            ref={el => (refs.current[i] = el)}
            type="button"
            role="tab"
            id={`${panelId}-tab-${item.key}`}
            aria-selected={isSelected}
            aria-controls={panelId}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onSelect(item.key)}
            onKeyDown={e => onKeyDown(e, i)}
            className={`shrink-0 rounded-full px-5 min-h-11 text-xs font-bold uppercase tracking-[0.12em] whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2 ${
              isSelected ? "bg-salsa-pink-deep text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900 hover:ring-slate-300"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
