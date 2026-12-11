"use client";
import { QRCodeSVG } from "qrcode.react";
import { useTranslations } from 'next-intl';
import { getPassStyle, passLabel, ticketDate, ticketNameSize } from "@/lib/passes";

// A paid pass as the attendee sees it: the pass details, tear line with notches, then the QR stub,
// as on the tickets page, in the cart and in the PDF.
// Phones: QR below, tear line across 15rem from the bottom. md and up: QR on the right, tear line 19rem from the right.
export default function PassTicket({ ticket }) {
  const t = useTranslations('Success');
  const { date, time } = ticketDate(ticket.purchaseDate);

  return (
    <div className="w-full max-w-[22rem] md:max-w-[52rem] mx-auto [filter:drop-shadow(0_24px_30px_rgba(15,23,42,0.14))_drop-shadow(0_2px_4px_rgba(15,23,42,0.06))]">
      <article className="ticket-notched [--n1x:0px] [--n1y:calc(100%_-_15rem)] [--n2x:100%] [--n2y:calc(100%_-_15rem)] md:[--notch:16px] md:[--n1x:calc(100%_-_19rem)] md:[--n1y:0px] md:[--n2x:calc(100%_-_19rem)] md:[--n2y:100%] grid grid-rows-[auto_15rem] md:grid-rows-none md:grid-cols-[minmax(0,1fr)_19rem] rounded-3xl bg-white">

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

        {/* QR STUB */}
        <div className="flex items-center justify-center rounded-b-3xl md:rounded-bl-none md:rounded-r-3xl bg-slate-50 border-t-2 md:border-t-0 md:border-l-2 border-dashed border-slate-300 p-6">
          <div className="w-44 h-44 md:w-56 md:h-56 rounded-2xl bg-white p-3 ring-1 ring-slate-200">
            <QRCodeSVG value={ticket.ticketID} size={256} style={{ width: "100%", height: "100%" }} level="H" />
          </div>
        </div>
      </article>
    </div>
  );
}
