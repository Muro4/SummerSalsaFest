// What a promoter may still change on a pass they registered, shared by the
// history tab and POST /api/tickets/edit.
import { calculateFinalPrice, getPriceAtDate } from "./pricing";
import { commissionFor } from "./passes";
import { promoterIdOf } from "./promoter-compat";

// Pass type and accommodation can be changed until 18 July, 23:59 festival-local time
// (Europe/Sofia, UTC+3 throughout July). The cut-off is the start of 19 July.
export function ticketEditDeadline(festivalYear) {
  const year = Number(festivalYear);
  if (!Number.isInteger(year) || year < 2000 || year > 9999) return null;
  return new Date(`${year}-07-19T00:00:00+03:00`);
}

export function ticketEditsOpen(festivalYear, now = new Date()) {
  const deadline = ticketEditDeadline(festivalYear);
  return !!deadline && new Date(now).getTime() < deadline.getTime();
}

// Only active passes registered by a promoter; website purchases were paid by card.
export const canEditTicket = (ticket, now) => ticket?.status === "active" && !!promoterIdOf(ticket) && ticketEditsOpen(ticket.festivalYear, now);

// A changed pass is charged at the price that applies on the day of the change.
export const passPriceAt = (passType, date) => passType === "Free Full Pass" ? 0 : getPriceAtDate(passType, new Date(date));

// What an admin's pass-type change writes to a ticket.
// - Passes registered by a promoter: today's price and the new pass's commission, whatever the
//   status, the same rule as the promoter's own change; their history table follows.
// - Website purchases: unchanged, only an unpaid (pending) ticket is repriced, with the website markup.
export function passTypeChange(ticket, passType, status, now = new Date()) {
  if (promoterIdOf(ticket)) return { passType, price: passPriceAt(passType, now), commission: commissionFor(passType) };
  return status === "pending" ? { passType, price: calculateFinalPrice(passType, true, now) } : { passType };
}
