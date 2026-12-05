// What a ticket brings in: pass, stay and name-change fees, less the ambassador's commission.
import { nameChangeFees } from "@/lib/name-change";

// Tickets created before the room system have no stored accommodationPrice.
const LEGACY_HOTEL_PRICES = { Detelina: 180, "Toro Negro": 130, Kabakum: 150, "ВСУ": 70 };

export const hasAccommodation = ticket => !!ticket.accommodation && ticket.accommodation !== "None";
export const accommodationPrice = ticket => Number.isFinite(ticket.accommodationPrice) ? ticket.accommodationPrice : (LEGACY_HOTEL_PRICES[ticket.accommodation] || 0);

export const ticketTotals = ticket => {
  const pass = ticket.price || 0;
  const stay = accommodationPrice(ticket);
  const fees = nameChangeFees(ticket);
  const commission = ticket.commission || 0;
  return { pass, stay, fees, commission, final: pass + stay + fees - commission };
};

// Only paid tickets count towards revenue.
export const isPaid = ticket => ticket.status === "active" || ticket.status === "used";
