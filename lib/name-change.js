// Pass-owner (name) change policy, shared by the ambassador UI and the API.
// Dates are festival-local (Europe/Sofia, UTC+3 throughout July):
//   until 6 July      → free
//   7 July – 26 July  → €25 per change, added to the ambassador's amount owed
//   from 27 July      → no changes
export const NAME_CHANGE_FEE = 25;
export const NAME_CHANGE_LIMIT = 20;

const sofiaMidnight = (year, day) => new Date(`${year}-07-${String(day).padStart(2, "0")}T00:00:00+03:00`);

export function nameChangeDates(festivalYear) {
  const year = Number(festivalYear);
  if (!Number.isInteger(year) || year < 2000 || year > 9999) return null;
  return { feeFrom: sofiaMidnight(year, 7), closedFrom: sofiaMidnight(year, 27) };
}

export function nameChangePolicy(festivalYear, now = new Date()) {
  const dates = nameChangeDates(festivalYear);
  const time = new Date(now).getTime();
  if (!dates || !(time < dates.closedFrom.getTime())) return { status: "closed", allowed: false, fee: 0 };
  if (time >= dates.feeFrom.getTime()) return { status: "fee", allowed: true, fee: NAME_CHANGE_FEE };
  return { status: "free", allowed: true, fee: 0 };
}

export const nameChangeFees = ticket => (Number.isFinite(ticket?.nameChangeFees) ? ticket.nameChangeFees : 0);
export const nameChangeCount = ticket => (Array.isArray(ticket?.nameChanges) ? ticket.nameChanges.length : 0);
