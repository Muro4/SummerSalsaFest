"use client";
import { QRCodeSVG } from "qrcode.react";
import { useTranslations } from 'next-intl';
import { getPassStyle, passLabel, ticketDate, ticketNameSize } from "@/lib/passes";

// A paid pass as the attendee sees it: QR stub, tear line with notches, then the pass details.
// Phones: QR on top, tear line across at 15rem. md and up: QR on the left, tear line down at 19rem.
export default function PassTicket({ ticket }) {
  const t = useTranslations('Success');
  const { date, time } = ticketDate(ticket.purchaseDate);

  return (
    <div className="w-full max-w-[22rem] md:max-w-[52rem] mx-auto [filter:drop-shadow(0_24px_30px_rgba(15,23,42,0.14))_drop-shadow(0_2px_4px_rgba(15,23,42,0.06))]">
      <article className="ticket-notched [--n1x:0px] [--n1y:15rem] [--n2x:100%] [--n2y:15rem] md:[--notch:16px] md:[--n1x:19rem] md:[--n1y:0px] md:[--n2x:19rem] md:[--n2y:100%] grid grid-rows-[15rem_auto] md:grid-rows-none md:grid-cols-[19rem_minmax(0,1fr)] rounded-3xl bg-white">

        {/* QR STUB */}
        <div className="flex items-center justify-center rounded-t-3xl md:rounded-tr-none md:rounded-l-3xl bg-slate-50 border-b-2 md:border-b-0 md:border-r-2 border-dashed border-slate-300 p-6">
          <div className="w-44 h-44 md:w-56 md:h-56 rounded-2xl bg-white p-3 ring-1 ring-slate-200">
            <QRCodeSVG value={ticket.ticketID} size={256} style={{ width: "100%", height: "100%" }} level="H" />
          </div>
        </div>

        {/* DETAILS */}
        <div className="min-w-0 flex flex-col p-6 md:p-10">
          <span className={`self-start inline-flex rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-[0.1em] ${getPassStyle(ticket.passType)}`}>
            {passLabel(ticket.passType, t)}
          </span>

          <h2
            className={`${ticketNameSize(ticket.userName)} mt-4 font-black uppercase leading-tight text-slate-900`}
            style={{ wordBreak: 'normal', overflowWrap: 'break-word', hyphens: 'none' }}
          >
            {ticket.userName}
          </h2>
          <p className="mt-1.5 font-mono text-sm font-bold tracking-[0.12em] text-slate-500 uppercase">{t('lblId')} {ticket.ticketID}</p>

          <dl className="mt-6 md:mt-auto pt-5 border-t border-dashed border-slate-200 grid grid-cols-2 sm:grid-cols-[1fr_1fr_auto] gap-x-6 gap-y-4">
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">{t('lblEvent')}</dt>
              <dd className="mt-1 font-bebas text-2xl leading-none tracking-wide text-slate-900">SSF {ticket.festivalYear}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">{t('lblPrice')}</dt>
              <dd className="mt-1 font-bebas text-2xl leading-none tracking-wide tabular-nums text-slate-900">{ticket.price} €</dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">{t('lblDate')}</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums whitespace-nowrap text-slate-900">{date} · {time}</dd>
            </div>
          </dl>
        </div>
      </article>
    </div>
  );
}
