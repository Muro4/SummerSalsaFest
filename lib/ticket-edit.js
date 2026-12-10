// What a guest dancer may still change on a pass they registered, shared by the
// history tab and POST /api/tickets/edit.
import { getPriceAtDate } from "./pricing";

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

// Only active passes registered by a guest dancer; website purchases were paid by card.
export const canEditTicket = (ticket, now) => ticket?.status === "active" && !!ticket.ambassadorId && ticketEditsOpen(ticket.festivalYear, now);

// A changed pass is charged at the price that applies on the day of the change.
export const passPriceAt = (passType, date) => passType === "Free Full Pass" ? 0 : getPriceAtDate(passType, new Date(date));
