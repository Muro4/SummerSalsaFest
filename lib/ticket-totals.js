// What a ticket brings in: pass, stay and name-change fees, less the ambassador's commission.
import { nameChangeFees } from "@/lib/name-change";

// The stay price is stored on the ticket when a bed is booked, and updated when the guest moves
// or an admin changes the hotel's ambassador price. There are no built-in hotel prices.
export const hasAccommodation = ticket => !!ticket.accommodation && ticket.accommodation !== "None";
export const accommodationPrice = ticket => hasAccommodation(ticket) && Number.isFinite(ticket.accommodationPrice) ? ticket.accommodationPrice : 0;

export const ticketTotals = ticket => {
  const pass = ticket.price || 0;
  const stay = accommodationPrice(ticket);
  const fees = nameChangeFees(ticket);
  const commission = ticket.commission || 0;
  return { pass, stay, fees, commission, final: pass + stay + fees - commission };
};

// Only paid tickets count towards revenue.
export const isPaid = ticket => ticket.status === "active" || ticket.status === "used";
