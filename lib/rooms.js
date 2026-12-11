import { promoterIdOf, promoterNameOf, promoterRateOf } from "./promoter-compat";
// Shared by the server and the live room views. Expired holds never consume capacity.
export const ROOM_LOCK_TTL = 10 * 60 * 1000;
// Beds one promoter may hold at once: the largest group the draft table allows (100 rows),
// so a registration never hits it, but a script cannot hold every bed in every hotel.
export const MAX_ACTIVE_HOLDS = 100;
export { FESTIVAL_HOTELS as HOTELS } from "./constants";
export const GENDERS = ["unspecified", "female", "male", "other"];
export const ROOM_TYPES = ["single", "double", "triple", "quad", "shared"];
export const CONFIRMED_TICKET_STATUSES = ["active", "used", "checked-in", "paid"];
// Festival accommodation is sold as a three-night stay unless an admin changes it.
export const STAY_NIGHTS = 3;
export const MAX_PRICE = 100000;
export const isPrice = value => Number.isFinite(value) && value >= 0 && value <= MAX_PRICE;

// Every bed has two prices, both per person per night in EUR:
// - the hotel rate (room.pricePerPersonPerNight): what the festival pays the hotel;
// - the promoter rate (room.promoterRate): what promoters are charged. It is set per
//   hotel by an admin and mirrored onto each room, because promoters can read rooms but not
//   settings. Rooms without one fall back to the hotel rate.
export const hotelRate = room => Number(room?.pricePerPersonPerNight) || 0;
export const promoterRate = room => isPrice(promoterRateOf(room)) ? promoterRateOf(room) : hotelRate(room);
export const promoterStayPrice = (room, nights = STAY_NIGHTS) => promoterRate(room) * nights;

export function roomType(room) {
  return ROOM_TYPES.includes(room.roomType) ? room.roomType : ({ 1: "single", 2: "double", 3: "triple", 4: "quad" }[room.capacity] || "shared");
}

export const byRoomNumber = (a, b) => String(a.roomNumber).localeCompare(String(b.roomNumber), undefined, { numeric: true });

export function roomState(room, now = Date.now()) {
  const legacyLocks = room.lockExpirations || {};
  const locks = [...(room.locks || [])];
  const occupants = [];
  for (const entry of room.occupants || []) {
    if (!entry) continue;
    const occupant = typeof entry === "string" ? { id: entry, days: STAY_NIGHTS } : entry;
    // Only legacy entries explicitly marked temporary are migrated. Never expire a ticket.
    if (!occupant.ticketId && Object.hasOwn(legacyLocks, String(occupant.id))) {
      locks.push({ ...occupant, draftId: String(occupant.id), ownerId: null, expiresAt: legacyLocks[occupant.id] });
    } else {
      occupants.push(occupant);
    }
  }
  const activeLocks = locks.filter(lock => Number(lock.expiresAt) > now);
  const used = occupants.length + activeLocks.length;
  return { occupants, locks: activeLocks, used, available: room.isBlocked ? 0 : Math.max(0, room.capacity - used) };
}

export function roomUpdate(room, state) {
  return {
    schemaVersion: 2,
    occupants: state.occupants,
    locks: state.locks,
    lockExpirations: {},
    status: state.occupants.length + state.locks.length >= room.capacity ? "full" : "available",
  };
}

// The permanent bed record for a confirmed ticket.
export function occupantFor(ticketId, ticket, days = STAY_NIGHTS) {
  return {
    id: ticketId, ticketId, ticketID: ticket.ticketID || ticketId,
    name: ticket.userName || "", gender: ticket.gender || "unspecified", passType: ticket.passType || "",
    promoterId: promoterIdOf(ticket) || ticket.userId || null, promoterName: promoterNameOf(ticket), days,
  };
}

export function remainingTime(expiresAt, now) {
  const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
