"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { FileSpreadsheet, Plus, Printer, Search, Settings2, Tag } from "lucide-react";
import Button from "@/components/Button";
import { BGN_PER_EUR } from "@/lib/constants";
import { downloadBytes, printDocument, XLSX_TYPE } from "@/lib/download";
import { euro, exportFileName, hotelLabel, hotelPrintHtml, hotelReport, hotelWorkbook, roomMatches } from "@/lib/hotel-report";
import { roomError, roomRequest } from "@/lib/room-client";
import { HOTELS, hotelRate } from "@/lib/rooms";
import useHotelSettings from "@/lib/useHotelSettings";
import useRooms from "@/lib/useRooms";
import { AmbassadorPricesDialog, HotelRatesDialog } from "./rooms/PriceDialogs";
import RoomEditor from "./rooms/RoomEditor";
import RoomTable from "./rooms/RoomTable";
import StayEditor from "./rooms/StayEditor";
import { Alert, inputClass } from "./rooms/ui";

// Hierarchy: page header (price settings) → hotel switcher → one hotel at a time
// (summary, filters, rooms). Spacing and type follow the 4-point scale in ./rooms/ui.

const AVAILABILITY = ["all", "available", "full", "blocked"];

function HotelTab({ ref, report, index, name, selected, matches, settingsReady, onSelect, onKeyDown }) {
  const t = useTranslations("RoomSystem");
  const { summary } = report;
  const filled = summary.beds ? Math.min(100, Math.round((summary.guests / summary.beds) * 100)) : 0;
  return (
    <button
      ref={ref} type="button" role="tab" id={`hotel-tab-${index}`} aria-selected={selected} aria-controls="hotel-panel" tabIndex={selected ? 0 : -1}
      aria-labelledby={`hotel-tab-${index}-name`} aria-describedby={`hotel-tab-${index}-stats`}
      onClick={onSelect} onKeyDown={onKeyDown}
      className={`flex cursor-pointer flex-col gap-2 rounded-2xl border bg-white p-4 text-left shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-salsa-pink ${selected ? "border-salsa-pink ring-2 ring-salsa-pink/20" : "border-gray-100 hover:border-pink-200"}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span id={`hotel-tab-${index}-name`} className={`font-bebas text-2xl leading-8 tracking-wide uppercase ${selected ? "text-salsa-pink" : "text-slate-900"}`}>{name}</span>
        {matches !== null && <span className="inline-flex h-6 items-center rounded-full bg-pink-50 px-2 text-xs font-bold text-salsa-pink">{t("matchCount", { count: matches })}</span>}
      </span>
      <span id={`hotel-tab-${index}-stats`} className="flex flex-col gap-2">
        <span className="text-xs font-bold text-slate-500">{t("guestsOfBeds", { guests: summary.guests, beds: summary.beds })}</span>
        <span aria-hidden="true" className="block h-1 overflow-hidden rounded-full bg-pink-50"><span className="block h-full rounded-full bg-salsa-pink transition-all" style={{ width: `${filled}%` }} /></span>
        <span className="text-xs text-slate-500">{t("remainingShort")} <span className="font-bold tabular-nums text-slate-900">{settingsReady ? euro(summary.remaining) : "—"}</span></span>
      </span>
    </button>
  );
}

function Stat({ label, value, caption, highlight = false }) {
  return (
    <div className={`flex flex-col gap-1 px-6 py-4 ${highlight ? "bg-pink-50" : ""}`}>
      <dt className={`text-xs font-bold uppercase tracking-widest ${highlight ? "text-salsa-pink" : "text-slate-500"}`}>{label}</dt>
      <dd className={`text-2xl font-bold leading-8 tabular-nums ${highlight ? "text-salsa-pink" : "text-slate-900"}`}>{value}</dd>
      {caption && <dd className="text-xs text-slate-500">{caption}</dd>}
    </div>
  );
}

export default function RoomsTab({ tickets = [], users = [] }) {
  const t = useTranslations("RoomSystem");
  const locale = useLocale();
  const { rooms, loading, error: roomsError, now, retry } = useRooms();
  const settings = useHotelSettings();
  const [hotelId, setHotelId] = useState(HOTELS[0]);
  const [search, setSearch] = useState("");
  const [availability, setAvailability] = useState("all");
  const [dialog, setDialog] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const tabRefs = useRef([]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const reports = HOTELS.map(id => hotelReport({ hotelId: id, rooms, now, tickets, users, financials: settings.financials, deposits: settings.deposits }));
  const selectedIndex = HOTELS.indexOf(hotelId);
  const report = reports[selectedIndex];
  const name = hotelLabel(hotelId, t);
  const searching = !!search.trim() || availability !== "all";
  const visibleRooms = report.rooms.filter(room => roomMatches(room, search, availability));
  const { summary, settings: hotel } = report;

  const open = next => { setError(""); setDialog(next); };
  const close = () => { setError(""); setDialog(null); };
  const mutate = async (body, success = t("saved")) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setError(""); setNotice("");
    try { await roomRequest("/api/rooms/manage", body); setNotice(success); setDialog(null); }
    catch (err) { setError(roomError(t, err)); }
    finally { busyRef.current = false; setBusy(false); }
  };

  const selectHotel = index => { setHotelId(HOTELS[index]); tabRefs.current[index]?.focus(); };
  const tabKeys = event => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step) { event.preventDefault(); selectHotel((selectedIndex + step + HOTELS.length) % HOTELS.length); }
    if (event.key === "Home") { event.preventDefault(); selectHotel(0); }
    if (event.key === "End") { event.preventDefault(); selectHotel(HOTELS.length - 1); }
  };

  // Files contain the whole hotel, whatever filters are on screen.
  const generatedAt = () => new Date().toLocaleString(locale === "bg" ? "bg-BG" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
  const downloadExcel = () => {
    try { downloadBytes(hotelWorkbook([report], t, generatedAt()), exportFileName([hotelId], t), XLSX_TYPE); }
    catch { setError(t("exportFailed")); }
  };
  const print = () => {
    try { printDocument(hotelPrintHtml([report], t, generatedAt(), locale)); }
    catch { setError(t("exportFailed")); }
  };

  const priceHotels = reports.map(entry => {
    const rates = entry.rooms.map(room => hotelRate(room.source));
    return {
      hotelId: entry.hotelId, name: hotelLabel(entry.hotelId, t), ...entry.settings,
      hotelRates: rates.length ? [Math.min(...rates), Math.max(...rates)] : entry.settings.defaultRate ? [entry.settings.defaultRate, entry.settings.defaultRate] : null,
    };
  });
  const settingsDisabled = busy || loading || !settings.ready;

  return (
    <div className="flex flex-col gap-6 font-montserrat text-slate-900">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="font-bebas text-4xl leading-10 tracking-wide uppercase">{t("managerTitle")}</h2>
          <p className="text-xs font-bold text-slate-500">{t("managerIntro")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={Tag} disabled={settingsDisabled} onClick={() => open({ kind: "ambassador" })}>{t("ambassadorPrices")}</Button>
          <Button size="sm" variant="outline" icon={Settings2} disabled={settingsDisabled} onClick={() => open({ kind: "rates" })}>{t("financialsAndRates")}</Button>
        </div>
      </header>

      {!dialog && error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {settings.error && <div role="alert" className="flex flex-wrap items-center gap-2 text-xs font-bold text-rose-700">{t("loadError")}<Button size="sm" variant="ghost" onClick={settings.retry}>{t("retry")}</Button></div>}
      {roomsError && <div role="alert" className="flex flex-wrap items-center gap-2 text-xs font-bold text-rose-700">{t("loadError")}<Button size="sm" variant="ghost" onClick={retry}>{t("retry")}</Button></div>}

      <div role="tablist" aria-label={t("hotels")} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {reports.map((entry, index) => (
          <HotelTab
            key={entry.hotelId} ref={node => { tabRefs.current[index] = node; }}
            report={entry} index={index} name={hotelLabel(entry.hotelId, t)} selected={index === selectedIndex} settingsReady={settings.ready}
            matches={searching ? entry.rooms.filter(room => roomMatches(room, search, availability)).length : null}
            onSelect={() => setHotelId(entry.hotelId)} onKeyDown={tabKeys}
          />
        ))}
      </div>

      <section id="hotel-panel" role="tabpanel" aria-labelledby={`hotel-tab-${selectedIndex}-name`} className="flex flex-col overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm">
        <header className="flex flex-col gap-4 border-b border-gray-100 p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-1">
            <h3 className="font-bebas text-4xl leading-10 tracking-wide uppercase">{name}</h3>
            <p className="text-xs font-bold text-slate-500">{t("roomsAndBeds", { rooms: report.rooms.length, beds: summary.beds })}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={Plus} disabled={busy || loading || roomsError || !settings.ready} onClick={() => open({ kind: "room", room: null })}>{t("addRoom")}</Button>
            <Button size="sm" variant="outline" icon={FileSpreadsheet} disabled={loading || !settings.ready} title={t("downloadExcelFor", { hotel: name })} onClick={downloadExcel}>{t("downloadExcel")}</Button>
            <Button size="sm" variant="outline" icon={Printer} disabled={loading || !settings.ready} title={t("printFor", { hotel: name })} onClick={print}>{t("printPdf")}</Button>
          </div>
        </header>

        {settings.ready && hotel.ambassadorRate === null && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50 px-6 py-3">
            <p className="text-xs font-bold text-amber-800">{t("ambassadorPriceMissing", { hotel: name })}</p>
            <Button size="sm" variant="ghost" className="!text-amber-800 hover:!text-amber-900" disabled={settingsDisabled} onClick={() => open({ kind: "ambassador" })}>{t("setPrices")}</Button>
          </div>
        )}

        <dl aria-label={t("hotelSummary", { hotel: name })} className="grid grid-cols-2 border-b border-gray-100 lg:grid-cols-4">
          <Stat label={t("confirmedGuests")} value={summary.guests} caption={t("heldAndFree", { held: summary.held, free: summary.free })} />
          <Stat label={t("roomTotals")} value={euro(summary.total)} caption={t("roomTotalsCaption")} />
          <Stat label={t("depositPaid")} value={settings.ready ? euro(hotel.deposit) : "—"} caption={settings.ready ? t("adjustmentsCaption", { amount: euro(hotel.adjustments) }) : null} />
          <Stat label={t("remainingOwed")} value={settings.ready && !loading ? euro(summary.remaining) : "—"} caption={settings.ready && !loading ? `${(summary.remaining * BGN_PER_EUR).toFixed(2)} ${t("bgn")}` : null} highlight />
        </dl>

        <div className="flex flex-col gap-4 border-b border-gray-100 px-6 py-4 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input aria-label={t("searchRooms")} className={`${inputClass} pl-10`} value={search} placeholder={t("roomSearchHint")} onChange={event => setSearch(event.target.value)} />
          </div>
          <div role="group" aria-label={t("availability")} className="flex shrink-0 gap-1 overflow-x-auto rounded-xl border border-gray-200 p-1">
            {AVAILABILITY.map(value => (
              <button key={value} type="button" aria-pressed={availability === value} onClick={() => setAvailability(value)}
                className={`h-8 shrink-0 cursor-pointer rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-salsa-pink ${availability === value ? "bg-pink-50 text-salsa-pink" : "text-slate-500 hover:text-slate-900"}`}>
                {t(value)}
              </button>
            ))}
          </div>
        </div>

        <RoomTable
          rooms={visibleRooms} allRooms={report.rooms.length} hotelName={name} now={now} busy={busy} loading={loading}
          onEdit={room => open({ kind: "room", room })}
          onManage={(room, guest) => open({ kind: "stay", stay: { mode: "manage", room, guest } })}
          onAssign={room => open({ kind: "stay", stay: { mode: "assign", room } })}
        />
      </section>

      {dialog?.kind === "room" && (
        <RoomEditor
          hotelId={hotelId} hotelName={name} room={dialog.room} defaultRate={hotel.defaultRate} busy={busy} error={error}
          onClose={close} onSave={body => mutate(body)}
          onDelete={room => mutate({ action: "delete", roomId: room.id }, t("roomDeleted"))}
        />
      )}
      {dialog?.kind === "stay" && (
        <StayEditor
          stay={dialog.stay} reports={reports} tickets={tickets} busy={busy} error={error}
          onClose={close} onSave={body => mutate(body)}
          onRelease={body => mutate(body, t("bedReleased"))}
        />
      )}
      {dialog?.kind === "rates" && <HotelRatesDialog hotels={priceHotels} busy={busy} error={error} onClose={close} onSave={body => mutate(body)} />}
      {dialog?.kind === "ambassador" && <AmbassadorPricesDialog hotels={priceHotels} busy={busy} error={error} onClose={close} onSave={body => mutate(body)} />}
    </div>
  );
}
