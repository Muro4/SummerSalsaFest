// Pass-owner (name) change policy, shared by the ambassador UI and the API.
// Dates are festival-local (Europe/Sofia, UTC+3 throughout July):
//   until 7 July      → free
//   8 July – 26 July  → €25 per change, added to the ambassador's amount owed
//   from 27 July      → no changes
export const NAME_CHANGE_FEE = 25;
export const NAME_CHANGE_LIMIT = 20;

const sofiaMidnight = (year, day) => new Date(`${year}-07-${String(day).padStart(2, "0")}T00:00:00+03:00`);

export function nameChangeDates(festivalYear) {
  const year = Number(festivalYear);
  if (!Number.isInteger(year) || year < 2000 || year > 9999) return null;
  return { feeFrom: sofiaMidnight(year, 8), closedFrom: sofiaMidnight(year, 27) };
}

export function nameChangePolicy(festivalYear, now = new Date()) {
  const dates = nameChangeDates(festivalYear);
  const time = new Date(now).getTime();
  if (!dates || !(time < dates.closedFrom.getTime())) return { status: "closed", allowed: false, fee: 0 };
  if (time >= dates.feeFrom.getTime()) return { status: "fee", allowed: true, fee: NAME_CHANGE_FEE };
  return { status: "free", allowed: true, fee: 0 };
}

// Attendees who bought their own pass pay the fee by card for every change, at any time
// until 27 July 23:59 (Sofia). The name changes only once Stripe confirms the payment.
export function userNameChangePolicy(festivalYear, now = new Date()) {
  const year = Number(festivalYear);
  if (!Number.isInteger(year) || year < 2000 || year > 9999) return { status: "closed", allowed: false, fee: 0 };
  if (!(new Date(now).getTime() < sofiaMidnight(year, 28).getTime())) return { status: "closed", allowed: false, fee: 0 };
  return { status: "fee", allowed: true, fee: NAME_CHANGE_FEE };
}

// When a name was changed, festival-local: "12.07.2027", or "12.07.2027 14:05" with the time.
export function formatChangeDate(iso, withTime = false) {
  const date = iso ? new Date(iso) : null;
  if (!date || isNaN(date)) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Sofia",
  }).formatToParts(date).map(part => [part.type, part.value]));
  const day = `${parts.day}.${parts.month}.${parts.year}`;
  return withTime ? `${day} ${parts.hour}:${parts.minute}` : day;
}

export const nameChangeFees = ticket => (Number.isFinite(ticket?.nameChangeFees) ? ticket.nameChangeFees : 0);
export const nameChangeCount = ticket => (Array.isArray(ticket?.nameChanges) ? ticket.nameChanges.length : 0);
