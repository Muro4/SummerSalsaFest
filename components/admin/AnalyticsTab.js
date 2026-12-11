"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import Button from "@/components/Button";
import { useTranslations } from 'next-intl';
import { PASS_TYPES, passLabel, euro } from "@/lib/passes";
import { accommodationPrice, hasAccommodation, isPaid } from "@/lib/ticket-totals";
import { nameChangeFees } from "@/lib/name-change";
import { promoterIdOf } from "@/lib/promoter-compat";

// Spacing, type and radii follow a 4-point scale.

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const formatDateDMY = (date) => {
   const d = date.getDate().toString().padStart(2, '0');
   const m = (date.getMonth() + 1).toString().padStart(2, '0');
   return `${d}.${m}.${date.getFullYear()}`;
};

// Mark colours for the pass mix, checked for colour-blind separation (yellow-600 keeps contrast on white).
const PASS_MARKS = { "Full Pass": "bg-salsa-pink", "Performers Pass": "bg-violet-600", "Free Full Pass": "bg-yellow-600" };

// Each paid ticket is a sale on its purchase date; each paid name change is a fee on its own date.
const revenueEvents = tickets => tickets.filter(isPaid).flatMap(ticket => {
   const sold = new Date(ticket.purchaseDate);
   const changes = (ticket.nameChanges || []).filter(change => change.fee > 0 && !isNaN(new Date(change.changedAt)));
   const logged = changes.reduce((sum, change) => sum + change.fee, 0);
   const events = [];
   if (!isNaN(sold)) events.push({
      date: sold, ticket, count: 1,
      pass: ticket.price || 0,
      stay: accommodationPrice(ticket),
      // Fees older than the change log are booked on the purchase date.
      fees: Math.max(nameChangeFees(ticket) - logged, 0),
      commission: ticket.commission || 0,
   });
   for (const change of changes) events.push({ date: new Date(change.changedAt), ticket, count: 0, pass: 0, stay: 0, fees: change.fee, commission: 0 });
   return events;
});
const netOf = event => event.pass + event.stay + event.fees - event.commission;

const Card = ({ className = "", children }) => <div className={`bg-white rounded-3xl border border-gray-200 shadow-sm p-6 md:p-8 ${className}`}>{children}</div>;
const Label = ({ children, className = "" }) => <p className={`text-xs font-black text-slate-400 uppercase tracking-widest ${className}`}>{children}</p>;

// Two-to-three way switch with a light sliding indicator.
function Segmented({ options, value, onChange, className = "" }) {
   const index = Math.max(options.findIndex(option => option.value === value), 0);
   const width = `calc((100% - 0.75rem) / ${options.length})`;
   return (
      <div className={`relative grid bg-slate-50 border border-gray-100 p-1.5 rounded-xl ${className}`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
         <div className="absolute top-1.5 bottom-1.5 bg-white border border-gray-200 rounded-lg shadow-sm transition-all duration-300 ease-out" style={{ width, left: `calc(0.375rem + ${width} * ${index})` }} />
         {options.map(option => (
            <Button key={option.value} variant="ghost" size="subSliderTab" onClick={() => onChange(option.value)} className={`relative z-10 ${option.value === value ? '!text-salsa-pink !cursor-default' : '!text-slate-400 hover:!text-slate-900 transition-colors'}`}>{option.label}</Button>
         ))}
      </div>
   );
}

// A ledger line with a thin bar showing its share of gross revenue.
function SourceRow({ label, value, share }) {
   return (
      <div>
         <div className="flex items-baseline justify-between gap-4">
            <span className="text-sm font-bold text-slate-600">{label}</span>
            <span className="text-base font-black text-slate-900 tabular-nums">{euro(value)}</span>
         </div>
         <div className="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full rounded-full bg-salsa-pink transition-all duration-500" style={{ width: `${share}%` }} />
         </div>
      </div>
   );
}

export default function AnalyticsTab({ tickets }) {
   const t = useTranslations('AnalyticsTab');

   const [timeRange, setTimeRange] = useState("day");
   const [timeOffset, setTimeOffset] = useState(0);
   const [chartMetric, setChartMetric] = useState("revenue");
   const [manualDateInput, setManualDateInput] = useState("");
   const [showCalendar, setShowCalendar] = useState(false);
   const [calDate, setCalDate] = useState(new Date());

   const dayNames = [t('days.mo'), t('days.tu'), t('days.we'), t('days.th'), t('days.fr'), t('days.sa'), t('days.su')];

   const getBaseDate = useCallback(() => {
      const d = startOfDay(new Date());
      if (timeRange === 'day') d.setDate(d.getDate() + timeOffset);
      else if (timeRange === 'week') d.setDate(d.getDate() - (d.getDay() || 7) + 1 + (timeOffset * 7));
      else if (timeRange === 'year') d.setFullYear(d.getFullYear() + timeOffset);
      return d;
   }, [timeRange, timeOffset]);

   const getPeriodBounds = useCallback(() => {
      const base = getBaseDate();
      if (timeRange === 'year') return { start: new Date(base.getFullYear(), 0, 1), end: new Date(base.getFullYear(), 11, 31, 23, 59, 59, 999) };
      const end = new Date(base);
      if (timeRange === 'week') end.setDate(end.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      return { start: base, end };
   }, [timeRange, getBaseDate]);

   const getPeriodLabel = useCallback(() => {
      const base = getBaseDate();
      if (timeRange === 'year') return base.getFullYear().toString();
      if (timeRange === 'week') { const e = new Date(base); e.setDate(e.getDate() + 6); return `${formatDateDMY(base)} - ${formatDateDMY(e)}`; }
      return formatDateDMY(base);
   }, [timeRange, getBaseDate]);

   useEffect(() => { setManualDateInput(getPeriodLabel()); }, [getPeriodLabel]);

   const jumpToDate = (targetDate) => {
      if (isNaN(targetDate)) return;
      const now = startOfDay(new Date());
      if (timeRange === 'day') setTimeOffset(Math.round((targetDate - now) / 86400000));
      else if (timeRange === 'week') {
         const tm = new Date(targetDate); tm.setDate(tm.getDate() - (tm.getDay() || 7) + 1);
         const nm = new Date(now); nm.setDate(nm.getDate() - (nm.getDay() || 7) + 1);
         setTimeOffset(Math.round((tm - nm) / (86400000 * 7)));
      } else if (timeRange === 'year') setTimeOffset(targetDate.getFullYear() - now.getFullYear());
   };

   const handleManualDateSubmit = () => {
      const parts = manualDateInput.split('.');
      if (parts.length === 3) jumpToDate(new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10)));
      else if (parts.length === 1 && manualDateInput.length === 4) jumpToDate(new Date(parseInt(manualDateInput, 10), 0, 1));
      else setManualDateInput(getPeriodLabel());
   };

   const events = useMemo(() => revenueEvents(tickets), [tickets]);

   // --- HEATMAP CALENDAR ---
   const salesByDate = useMemo(() => {
      const map = {};
      for (const event of events) {
         if (!event.count) continue;
         const key = `${event.date.getFullYear()}-${event.date.getMonth()}-${event.date.getDate()}`;
         map[key] = (map[key] || 0) + 1;
      }
      return map;
   }, [events]);

   const getHeatmapColor = (count) => {
      if (!count) return 'bg-slate-50 text-slate-400 hover:bg-slate-100';
      if (count <= 2) return 'bg-salsa-pink/20 text-salsa-pink hover:bg-salsa-pink/30';
      if (count <= 5) return 'bg-salsa-pink/50 text-white hover:bg-salsa-pink/60';
      if (count <= 10) return 'bg-salsa-pink/80 text-white hover:bg-salsa-pink/90';
      return 'bg-salsa-pink text-white shadow-md shadow-salsa-pink/30';
   };

   const renderCalendarCells = () => {
      const year = calDate.getFullYear();
      const month = calDate.getMonth();
      const firstDay = new Date(year, month, 1).getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const cells = [];
      for (let i = 0; i < (firstDay === 0 ? 6 : firstDay - 1); i++) cells.push(<div key={`empty-${i}`} className="h-8" />);
      for (let d = 1; d <= daysInMonth; d++) {
         const sales = salesByDate[`${year}-${month}-${d}`] || 0;
         cells.push(
            <button
               key={d}
               onClick={() => { jumpToDate(new Date(year, month, d)); setTimeRange('day'); setShowCalendar(false); }}
               className={`cursor-pointer h-8 rounded-lg flex items-center justify-center text-[10px] font-black transition-all ${getHeatmapColor(sales)}`}
               title={t('calSold', { count: sales })}
            >
               {d}
            </button>
         );
      }
      return cells;
   };

   // --- PERIOD FIGURES ---
   const bounds = getPeriodBounds();
   const periodEvents = events.filter(event => event.date >= bounds.start && event.date <= bounds.end);
   const sales = periodEvents.filter(event => event.count);
   const totals = periodEvents.reduce((sum, event) => ({
      pass: sum.pass + event.pass, stay: sum.stay + event.stay, fees: sum.fees + event.fees, commission: sum.commission + event.commission,
   }), { pass: 0, stay: 0, fees: 0, commission: 0 });
   const gross = totals.pass + totals.stay + totals.fees;
   const net = gross - totals.commission;
   const share = value => gross > 0 ? Math.round((value / gross) * 100) : 0;

   const passCounts = PASS_TYPES.map(type => ({ type, count: sales.filter(event => event.ticket.passType === type).length }));
   const otherCount = sales.length - passCounts.reduce((sum, pass) => sum + pass.count, 0);
   const viaPromoters = sales.filter(event => promoterIdOf(event.ticket)).length;
   const withStay = sales.filter(event => hasAccommodation(event.ticket)).length;

   const getChartData = () => {
      const valueOf = event => chartMetric === 'revenue' ? netOf(event) : event.count;
      let names, bucketOf;
      if (timeRange === 'day') {
         names = Array.from({ length: 24 }, (_, i) => `${i.toString().padStart(2, '0')}:00`);
         bucketOf = date => date.getHours();
      } else if (timeRange === 'week') {
         names = dayNames;
         bucketOf = date => (date.getDay() + 6) % 7;
      } else {
         names = [t('months.jan'), t('months.feb'), t('months.mar'), t('months.apr'), t('months.may'), t('months.jun'), t('months.jul'), t('months.aug'), t('months.sep'), t('months.oct'), t('months.nov'), t('months.dec')];
         bucketOf = date => date.getMonth();
      }
      const values = names.map(() => 0);
      for (const event of periodEvents) values[bucketOf(event.date)] += valueOf(event);
      return names.map((name, i) => ({ name, value: values[i] }));
   };

   const CustomTooltip = ({ active, payload, label }) => {
      if (!active || !payload?.length) return null;
      return (
         <div className="bg-white border border-gray-200 p-4 rounded-2xl shadow-lg font-montserrat text-xs z-50 relative">
            <p className="font-bold mb-1 text-slate-400">{label}</p>
            <p className="font-black text-lg text-slate-900 tabular-nums">
               {chartMetric === 'revenue' ? euro(payload[0].value) : <>{payload[0].value} <span className="font-bold text-xs text-slate-400 uppercase tracking-widest">{t('ttTickets')}</span></>}
            </p>
         </div>
      );
   };

   const chartColor = chartMetric === 'revenue' ? "#10b981" : "#e84b8a";

   return (
      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">

         {/* TIME CONTROL BAR */}
         <div className="bg-white p-2 rounded-3xl border border-gray-200 shadow-sm flex flex-col md:flex-row items-center w-full md:w-max gap-2 md:gap-4">
            <Segmented
               className="w-full md:w-[260px]"
               value={timeRange}
               onChange={range => { setTimeRange(range); setTimeOffset(0); }}
               options={[{ value: 'day', label: t('tabDay') }, { value: 'week', label: t('tabWeek') }, { value: 'year', label: t('tabYear') }]}
            />

            <div className="hidden md:block w-px h-8 bg-gray-100" />

            <div className="flex items-center gap-1 w-full md:w-auto justify-between px-2 relative">
               <button onClick={() => setTimeOffset(p => p - 1)} aria-label={t('btnPrev')} className="p-2 hover:bg-slate-50 rounded-xl text-slate-500 transition-all cursor-pointer"><ChevronLeft size={16} /></button>
               <div className="relative flex items-center justify-center min-w-[130px] px-1">
                  <input type="text" value={manualDateInput} onChange={(e) => setManualDateInput(e.target.value)} onBlur={handleManualDateSubmit} onKeyDown={(e) => e.key === 'Enter' && handleManualDateSubmit()} className="w-full text-center text-[11px] font-black uppercase tracking-widest text-slate-700 outline-none bg-transparent selection:bg-salsa-pink selection:text-white" placeholder="DD.MM.YYYY" />
               </div>
               <button onClick={() => { setCalDate(getBaseDate()); setShowCalendar(!showCalendar); }} aria-label={t('btnCalendar')} className={`p-2 rounded-xl transition-all cursor-pointer ${showCalendar ? 'bg-pink-50 text-salsa-pink' : 'text-slate-400 hover:text-salsa-pink hover:bg-pink-50'}`}>
                  <Calendar size={16} />
               </button>
               <button onClick={() => setTimeOffset(p => p + 1)} aria-label={t('btnNext')} className="p-2 hover:bg-slate-50 rounded-xl text-slate-500 transition-all cursor-pointer"><ChevronRight size={16} /></button>

               {showCalendar && (
                  <>
                     <div className="fixed inset-0 z-40 cursor-default" onClick={() => setShowCalendar(false)} />
                     <div className="absolute top-full mt-4 right-0 md:left-1/2 md:-translate-x-1/2 w-72 bg-white rounded-3xl shadow-[0_20px_60px_rgba(0,0,0,0.1)] border border-gray-100 z-50 p-5 font-montserrat animate-in fade-in slide-in-from-top-2 duration-200">
                        <div className="flex justify-between items-center mb-5">
                           <button onClick={() => setCalDate(new Date(calDate.getFullYear(), calDate.getMonth() - 1, 1))} className="cursor-pointer p-2 hover:bg-slate-50 rounded-xl text-slate-500"><ChevronLeft size={14} /></button>
                           <span className="font-black text-xs uppercase tracking-widest text-slate-800">{calDate.toLocaleString('default', { month: 'long', year: 'numeric' })}</span>
                           <button onClick={() => setCalDate(new Date(calDate.getFullYear(), calDate.getMonth() + 1, 1))} className="cursor-pointer p-2 hover:bg-slate-50 rounded-xl text-slate-500"><ChevronRight size={14} /></button>
                        </div>
                        <div className="grid grid-cols-7 gap-1 text-center mb-2">
                           {dayNames.map(d => <div key={d} className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{d}</div>)}
                        </div>
                        <div className="grid grid-cols-7 gap-1">{renderCalendarCells()}</div>
                        <div className="mt-5 pt-4 border-t border-gray-50 flex items-center justify-center gap-2 text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                           <span>{t('btnLess')}</span>
                           <div className="w-3 h-3 rounded-sm bg-slate-50 border border-gray-100" />
                           <div className="w-3 h-3 rounded-sm bg-salsa-pink/20" />
                           <div className="w-3 h-3 rounded-sm bg-salsa-pink/50" />
                           <div className="w-3 h-3 rounded-sm bg-salsa-pink/80" />
                           <div className="w-3 h-3 rounded-sm bg-salsa-pink" />
                           <span>{t('btnMore')}</span>
                        </div>
                     </div>
                  </>
               )}
            </div>
         </div>

         {/* HEADLINE: net revenue, then where it comes from */}
         <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
            <Card className="md:col-span-1 flex flex-col justify-center">
               <Label className="mb-4">{t('netRev')}</Label>
               <p className="font-bebas tracking-wide text-5xl xl:text-6xl text-emerald-500 leading-none tabular-nums">{euro(net)}</p>
               <p className="mt-4 text-xs font-bold text-slate-400">{t('netHint')}</p>
            </Card>
            <Card className="flex flex-col justify-center">
               <Label className="mb-4">{t('grossRev')}</Label>
               <p className="font-bebas tracking-wide text-4xl xl:text-5xl text-slate-900 leading-none tabular-nums">{euro(gross)}</p>
               <p className="mt-4 text-xs font-bold text-slate-400">{t('grossHint')}</p>
            </Card>
            <Card className="flex flex-col justify-center">
               <Label className="mb-4">{t('commissions')}</Label>
               <p className="font-bebas tracking-wide text-4xl xl:text-5xl text-slate-900 leading-none tabular-nums">{euro(-totals.commission)}</p>
               <p className="mt-4 text-xs font-bold text-slate-400">{t('commissionsHint', { count: viaPromoters })}</p>
            </Card>
         </div>

         {/* DETAIL: revenue sources and pass mix */}
         <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
            <Card>
               <Label className="mb-6">{t('sourcesTitle')}</Label>
               <div className="space-y-4">
                  <SourceRow label={t('srcPasses')} value={totals.pass} share={share(totals.pass)} />
                  <SourceRow label={t('srcStays')} value={totals.stay} share={share(totals.stay)} />
                  <SourceRow label={t('srcFees')} value={totals.fees} share={share(totals.fees)} />
               </div>
               <dl className="mt-6 pt-4 border-t border-gray-100 space-y-2 text-sm">
                  <div className="flex justify-between gap-4"><dt className="font-bold text-slate-500">{t('grossRev')}</dt><dd className="font-black text-slate-900 tabular-nums">{euro(gross)}</dd></div>
                  <div className="flex justify-between gap-4"><dt className="font-bold text-slate-500">{t('commissions')}</dt><dd className="font-black text-slate-900 tabular-nums">{euro(-totals.commission)}</dd></div>
                  <div className="flex justify-between gap-4 pt-2"><dt className="font-black uppercase tracking-widest text-xs text-slate-900 self-center">{t('netRev')}</dt><dd className="font-black text-lg text-emerald-500 tabular-nums">{euro(net)}</dd></div>
               </dl>
            </Card>

            <Card>
               <div className="flex items-baseline justify-between gap-4 mb-6">
                  <Label>{t('ticketsSold')}</Label>
                  <span className="font-bebas tracking-wide text-4xl text-slate-900 leading-none tabular-nums">{sales.length}</span>
               </div>
               <div className="space-y-4">
                  {passCounts.map(({ type, count }) => (
                     <div key={type}>
                        <div className="flex items-baseline justify-between gap-4">
                           <span className="flex items-center gap-2 text-sm font-bold text-slate-600"><span aria-hidden="true" className={`w-3 h-3 rounded-full ${PASS_MARKS[type]}`} />{passLabel(type, t)}</span>
                           <span className="text-base font-black text-slate-900 tabular-nums">{count}</span>
                        </div>
                        <div className="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                           <div className={`h-full rounded-full transition-all duration-500 ${PASS_MARKS[type]}`} style={{ width: `${sales.length ? Math.round((count / sales.length) * 100) : 0}%` }} />
                        </div>
                     </div>
                  ))}
                  {otherCount > 0 && <p className="text-xs font-bold text-slate-400">{t('otherPasses', { count: otherCount })}</p>}
               </div>
               <div className="mt-6 pt-4 border-t border-gray-100 grid grid-cols-3 gap-4 text-center">
                  <div><p className="text-lg font-black text-slate-900 tabular-nums">{sales.length - viaPromoters}</p><p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1">{t('channelOnline')}</p></div>
                  <div><p className="text-lg font-black text-slate-900 tabular-nums">{viaPromoters}</p><p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1">{t('channelGuest')}</p></div>
                  <div><p className="text-lg font-black text-slate-900 tabular-nums">{withStay}</p><p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1">{t('withStay')}</p></div>
               </div>
            </Card>
         </div>

         {/* TREND */}
         <div className="bg-white p-6 md:p-12 rounded-[3rem] border border-gray-200 shadow-sm relative z-10">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-6">
               <div>
                  <h2 className="font-bebas tracking-wide text-4xl md:text-5xl text-slate-900 uppercase leading-none">{t('perfTitle')}</h2>
                  <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest mt-2">{t('perfDesc')} {getPeriodLabel()}</p>
               </div>
               <Segmented
                  className="w-full md:w-[240px]"
                  value={chartMetric}
                  onChange={setChartMetric}
                  options={[{ value: 'revenue', label: t('btnRevenue') }, { value: 'tickets', label: t('btnTickets') }]}
               />
            </div>

            <div className="w-full overflow-x-auto pb-4">
               <div className="h-[400px] min-w-[800px]">
                  <ResponsiveContainer width="100%" height="100%">
                     <AreaChart data={getChartData()} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                        <defs>
                           <linearGradient id="cs" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={chartColor} stopOpacity={0.2} /><stop offset="95%" stopColor={chartColor} stopOpacity={0} /></linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 700, fill: '#94a3b8', fontFamily: 'Montserrat' }} dy={10} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 700, fill: '#94a3b8', fontFamily: 'Montserrat' }} dx={-10} label={{ value: chartMetric === 'revenue' ? t('chartRevY') : t('chartTixY'), angle: -90, position: 'insideLeft', offset: 10, fill: '#94a3b8', dy: -10, fontSize: 10, fontWeight: 700, fontFamily: 'Montserrat' }} />
                        <Tooltip content={<CustomTooltip />} cursor={{ stroke: '#e2e8f0', strokeWidth: 2 }} />
                        <Area type="monotone" dataKey="value" stroke={chartColor} strokeWidth={2} fill="url(#cs)" activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} />
                     </AreaChart>
                  </ResponsiveContainer>
               </div>
            </div>
         </div>
      </div>
   );
}
