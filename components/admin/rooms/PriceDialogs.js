"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import Button from "@/components/Button";
import RoomModal from "@/components/rooms/RoomModal";
import { euro } from "@/lib/hotel-report";
import { STAY_NIGHTS } from "@/lib/rooms";
import { Alert, DialogActions, inputClass } from "./ui";

const headCell = "px-4 py-3 text-left text-xs font-bold uppercase tracking-widest text-slate-500";
const hotelCell = "py-3 pl-0 pr-4 text-left font-bebas text-2xl font-normal leading-8 tracking-wide text-slate-900";
const rateRange = ([low, high]) => low === high ? euro(low) : `${euro(low)} – ${euro(high)}`;

// What the festival pays each hotel: default nightly rate for new rooms, deposit and adjustments.
export function HotelRatesDialog({ hotels, busy, error, onSave, onClose }) {
  const t = useTranslations("RoomSystem");
  const [form, setForm] = useState(hotels);
  const fields = ["defaultRate", "deposit", "adjustments"];
  const change = (hotelId, key, value) => setForm(previous => previous.map(hotel => hotel.hotelId === hotelId ? { ...hotel, [key]: value } : hotel));
  const submit = event => {
    event.preventDefault();
    onSave({ action: "financials", hotels: form.map(hotel => ({ hotelId: hotel.hotelId, defaultRate: Number(hotel.defaultRate), deposit: Number(hotel.deposit), adjustments: Number(hotel.adjustments) })) });
  };
  return (
    <RoomModal title={t("financialsAndRates")} wide busy={busy} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-6">
        <p className="text-xs text-slate-500">{t("financialHint")}</p>
        {error && <Alert>{error}</Alert>}
        <fieldset disabled={busy} className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse">
            <thead><tr><th className={`${headCell} pl-0`}>{t("hotel")}</th>{fields.map(key => <th key={key} className={headCell}>{t(key)}</th>)}</tr></thead>
            <tbody>
              {form.map(hotel => (
                <tr key={hotel.hotelId} className="border-t border-gray-100">
                  <th scope="row" className={hotelCell}>{hotel.name}</th>
                  {fields.map(key => (
                    <td key={key} className="px-4 py-3">
                      <input aria-label={t("hotelFinancialField", { hotel: hotel.name, field: t(key) })} className={inputClass} type="number" min={key === "adjustments" ? undefined : "0"} step="0.01" required value={hotel[key]} onChange={event => change(hotel.hotelId, key, event.target.value)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </fieldset>
        <p className="text-xs text-slate-500">{t("adjustmentHint")}</p>
        <DialogActions>
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>{t("cancel")}</Button>
          <Button size="sm" type="submit" isLoading={busy}>{t("save")}</Button>
        </DialogActions>
      </form>
    </RoomModal>
  );
}

// What ambassadors pay per person per night. Hotels never see these prices.
export function AmbassadorPricesDialog({ hotels, busy, error, onSave, onClose }) {
  const t = useTranslations("RoomSystem");
  const [values, setValues] = useState(() => Object.fromEntries(hotels.map(hotel => [hotel.hotelId, hotel.ambassadorRate ?? ""])));
  const filled = hotels.filter(hotel => String(values[hotel.hotelId]).trim() !== "");
  const submit = event => {
    event.preventDefault();
    onSave({ action: "ambassadorRates", hotels: filled.map(hotel => ({ hotelId: hotel.hotelId, ambassadorRate: Number(values[hotel.hotelId]) })) });
  };
  return (
    <RoomModal title={t("ambassadorPrices")} wide busy={busy} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-6">
        <p className="text-xs text-slate-500">{t("ambassadorPricesHint")}</p>
        {error && <Alert>{error}</Alert>}
        <fieldset disabled={busy} className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse">
            <thead>
              <tr>
                <th className={`${headCell} pl-0`}>{t("hotel")}</th>
                <th className={headCell}>{t("hotelRateColumn")}</th>
                <th className={headCell}>{t("ambassadorPrice")}</th>
                <th className={`${headCell} text-right`}>{t("ambassadorStay", { nights: STAY_NIGHTS })}</th>
              </tr>
            </thead>
            <tbody>
              {hotels.map(hotel => {
                const value = String(values[hotel.hotelId]).trim();
                const price = value === "" ? null : Number(value);
                const below = price !== null && hotel.hotelRates && price < hotel.hotelRates[1];
                return (
                  <tr key={hotel.hotelId} className="border-t border-gray-100 align-top">
                    <th scope="row" className={hotelCell}>{hotel.name}</th>
                    <td className="px-4 py-3 text-base tabular-nums leading-10 text-slate-500">{hotel.hotelRates ? rateRange(hotel.hotelRates) : "—"}</td>
                    <td className="px-4 py-3">
                      <input aria-label={t("hotelFinancialField", { hotel: hotel.name, field: t("ambassadorPrice") })} className={inputClass} type="number" min="0" step="0.01" required={hotel.ambassadorRate !== null} placeholder={t("notSet")} value={values[hotel.hotelId]} onChange={event => setValues(previous => ({ ...previous, [hotel.hotelId]: event.target.value }))} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="block text-base font-bold leading-10 tabular-nums text-slate-900">{price === null || !Number.isFinite(price) ? "—" : euro(price * STAY_NIGHTS)}</span>
                      {price === null && <span className="block text-xs text-slate-500">{t("hotelRateApplies")}</span>}
                      {below && <span className="block text-xs font-bold text-amber-700">{t("belowHotelRate")}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </fieldset>
        <DialogActions>
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>{t("cancel")}</Button>
          <Button size="sm" type="submit" disabled={!filled.length} isLoading={busy}>{t("save")}</Button>
        </DialogActions>
      </form>
    </RoomModal>
  );
}
