import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requireRoom, requestBody } from "@/lib/room-server";
import { CONFIRMED_TICKET_STATUSES, HOTELS, MAX_PRICE, ROOM_TYPES, STAY_NIGHTS, canBookRooms, promoterRate, isPrice, isRoomOnlyGuest, occupantFor, roomOnlyOccupant, roomState, roomUpdate } from "@/lib/rooms";
import { isAttendeeName } from "@/lib/validation";
import { BOARD_OPTIONS } from "@/lib/constants";

// Superadmin room management. Each action has its own handler; every write that touches
// rooms or tickets runs in a transaction against current data.

const invalid = () => new ApiError("invalidInput");
const settingsDoc = name => adminDb.collection("settings").doc(name);
const roomDoc = id => adminDb.collection("rooms").doc(documentId(id));

function roomFields(body) {
  const { hotelId, roomNumber, capacity, pricePerPersonPerNight, roomType, board = "none" } = body;
  if (!HOTELS.includes(hotelId) || typeof roomNumber !== "string" || !roomNumber.trim() || roomNumber.length > 80 ||
      !Number.isInteger(capacity) || capacity < 1 || capacity > 20 ||
      !isPrice(pricePerPersonPerNight) || !ROOM_TYPES.includes(roomType) || !BOARD_OPTIONS.includes(board)) throw invalid();
  if (body.isBlocked !== undefined && typeof body.isBlocked !== "boolean") throw invalid();
  return { hotelId, roomNumber: roomNumber.trim(), capacity, pricePerPersonPerNight, roomType, board };
}

// The promoters a locked room is reserved for. Every id must belong to a promoter account
// with accommodation access.
// Read inside the transaction; an unlocked room never keeps a list.
const MAX_RESERVED_PROMOTERS = 50;
async function reservedPromoters(tx, ids = [], isBlocked) {
  if (!Array.isArray(ids) || ids.length > MAX_RESERVED_PROMOTERS) throw invalid();
  const unique = [...new Set(ids.map(documentId))];
  if (unique.length !== ids.length) throw invalid();
  if (!isBlocked || !unique.length) return [];
  const users = await tx.getAll(...unique.map(id => adminDb.collection("users").doc(id)));
  if (users.some(user => user.data()?.role !== "promoter" || !canBookRooms(user.data()))) throw new ApiError("invalidPromoter");
  return unique;
}

function validDays(days) {
  if (!Number.isInteger(days) || days < 1 || days > 14) throw invalid();
  return days;
}

// Validates a per-hotel settings list: known hotels, no duplicates, valid values.
function hotelList(hotels, valid) {
  if (!Array.isArray(hotels) || !hotels.length || hotels.length > HOTELS.length ||
      new Set(hotels.map(hotel => hotel?.hotelId)).size !== hotels.length) throw invalid();
  if (!hotels.every(hotel => hotel && HOTELS.includes(hotel.hotelId) && valid(hotel))) throw invalid();
  return hotels;
}

// The promoter rate a room of this hotel should carry; null falls back to the hotel rate.
const savedPromoterRate = (financials, hotelId) => isPrice(financials?.[hotelId]?.promoterRate) ? financials[hotelId].promoterRate : null;

// A guest keeps the nightly price they were sold at while they stay in the same hotel.
// Moving them to another hotel charges that hotel's current promoter rate.
function nightlyPrice(ticket, room) {
  const sameHotel = ticket.accommodation === room.hotelId && ticket.days > 0 && Number.isFinite(ticket.accommodationPrice);
  return sameHotel ? ticket.accommodationPrice / ticket.days : promoterRate(room);
}

async function saveFinancials(body) {
  const hotels = hotelList(body.hotels, hotel => isPrice(hotel.defaultRate) && isPrice(hotel.deposit) &&
    Number.isFinite(hotel.adjustments) && Math.abs(hotel.adjustments) <= MAX_PRICE);
  await adminDb.runTransaction(async tx => {
    const [rates, deposits] = await tx.getAll(settingsDoc("hotel_financials"), settingsDoc("hotel_deposits"));
    const nextRates = { ...rates.data() };
    const nextDeposits = { ...deposits.data() };
    for (const { hotelId, defaultRate, adjustments, deposit } of hotels) {
      nextRates[hotelId] = { ...nextRates[hotelId], defaultRate, adjustments };
      nextDeposits[hotelId] = deposit;
    }
    tx.set(settingsDoc("hotel_financials"), nextRates);
    tx.set(settingsDoc("hotel_deposits"), nextDeposits);
  });
}

// Saves what promoters pay per person per night and mirrors it onto every room of the hotel.
// Active passes staying there are repriced, so promoters always owe the current price;
// checked-in passes keep the price they had.
async function savePromoterRates(body) {
  const hotels = hotelList(body.hotels, hotel => isPrice(hotel.promoterRate));
  await adminDb.runTransaction(async tx => {
    const financials = await tx.get(settingsDoc("hotel_financials"));
    const roomPages = await Promise.all(hotels.map(hotel => tx.get(adminDb.collection("rooms").where("hotelId", "==", hotel.hotelId))));
    const ticketPages = await Promise.all(hotels.map(hotel => tx.get(adminDb.collection("tickets").where("accommodation", "==", hotel.hotelId).where("status", "==", "active"))));
    const next = { ...financials.data() };
    hotels.forEach(({ hotelId, promoterRate: rate }, index) => {
      next[hotelId] = { ...next[hotelId], promoterRate: rate };
      for (const room of roomPages[index].docs) tx.update(room.ref, { promoterRate: rate });
      for (const ticket of ticketPages[index].docs) {
        const days = ticket.data().days > 0 ? ticket.data().days : STAY_NIGHTS;
        tx.update(ticket.ref, { accommodationPrice: days * rate });
      }
    });
    tx.set(settingsDoc("hotel_financials"), next);
  });
}

async function createRoom(body) {
  const fields = roomFields(body);
  const ref = adminDb.collection("rooms").doc();
  await adminDb.runTransaction(async tx => {
    const financials = await tx.get(settingsDoc("hotel_financials"));
    const isBlocked = body.isBlocked === true;
    const allowedPromoterIds = await reservedPromoters(tx, body.allowedPromoterIds, isBlocked);
    tx.create(ref, {
      ...fields, ...roomUpdate(fields, { occupants: [], locks: [] }),
      isBlocked, allowedPromoterIds, promoterRate: savedPromoterRate(financials.data(), fields.hotelId),
    });
  });
  return { roomId: ref.id };
}

async function changeRoom(body) {
  const ref = roomDoc(body.roomId);
  await adminDb.runTransaction(async tx => {
    const [snapshot, financials] = await tx.getAll(ref, settingsDoc("hotel_financials"));
    const room = requireRoom(snapshot);
    const state = roomState(room, Date.now());
    if (body.action === "delete") {
      if (state.used) throw new ApiError("roomInUse", 409);
      tx.delete(ref);
    } else if (body.action === "block") {
      if (typeof body.isBlocked !== "boolean") throw invalid();
      // Without a list, the promoters already reserved stay reserved.
      const allowedPromoterIds = await reservedPromoters(tx, body.allowedPromoterIds ?? room.allowedPromoterIds, body.isBlocked);
      tx.update(ref, { ...roomUpdate(room, state), isBlocked: body.isBlocked, allowedPromoterIds });
    } else {
      const fields = roomFields(body);
      if (fields.capacity < state.used) throw new ApiError("capacityInUse", 409);
      // Guests cannot be moved to another hotel by editing their room.
      if (state.used && fields.hotelId !== room.hotelId) throw new ApiError("roomInUse", 409);
      const isBlocked = typeof body.isBlocked === "boolean" ? body.isBlocked : !!room.isBlocked;
      const allowedPromoterIds = await reservedPromoters(tx, body.allowedPromoterIds ?? room.allowedPromoterIds, isBlocked);
      tx.update(ref, {
        ...fields, ...roomUpdate(fields, state),
        promoterRate: savedPromoterRate(financials.data(), fields.hotelId),
        isBlocked, allowedPromoterIds,
      });
    }
  });
}

// assign (or move), evict, and days: the ticket and every affected room change together.
async function allocate(body) {
  const ticketRef = adminDb.collection("tickets").doc(documentId(body.ticketId));
  await adminDb.runTransaction(async tx => {
    const ticketSnap = await tx.get(ticketRef);
    if (!ticketSnap.exists) throw new ApiError("ticketMissing", 404);
    const ticket = ticketSnap.data();
    const sourceId = ticket.roomId || body.sourceRoomId || null;
    const targetId = body.action === "assign" ? documentId(body.roomId) : body.action === "days" ? sourceId : null;
    const ids = [...new Set([sourceId, targetId].filter(Boolean).map(documentId))];
    const snaps = ids.length ? await tx.getAll(...ids.map(id => adminDb.collection("rooms").doc(id))) : [];
    const now = Date.now();
    const entries = new Map(snaps.map(snap => {
      const room = requireRoom(snap);
      return [snap.id, { ref: snap.ref, room, state: roomState(room, now) }];
    }));
    const isTicket = occ => occ.ticketId === ticketSnap.id || occ.id === ticketSnap.id || occ.id === ticket.ticketID;
    const source = entries.get(sourceId);
    if (sourceId && !source?.state.occupants.some(isTicket)) throw new ApiError("assignmentMismatch", 409);
    if (body.action === "days" && !source) throw new ApiError("assignmentMismatch", 409);
    const days = validDays(body.days ?? (ticket.days || STAY_NIGHTS));
    if (source) source.state.occupants = source.state.occupants.filter(occ => !isTicket(occ));

    const target = entries.get(targetId);
    if (target) {
      if (!CONFIRMED_TICKET_STATUSES.includes(ticket.status)) throw new ApiError("ticketInactive", 409);
      // Locking keeps promoters out; admins may still fill a locked room.
      if (target.state.occupants.length + target.state.locks.length >= target.room.capacity) throw new ApiError("roomFull", 409);
      target.state.occupants.push(occupantFor(ticketSnap.id, ticket, days));
    }
    for (const { ref, room, state } of entries.values()) tx.update(ref, roomUpdate(room, state));
    tx.update(ticketRef, {
      roomId: targetId || null,
      accommodation: target?.room.hotelId || "None",
      days: target ? days : 0,
      accommodationPrice: target ? days * nightlyPrice(ticket, target.room) : 0,
    });
  });
}

// Guests without a pass live only on the room: addGuest, moveGuest, guestDays, evictGuest.
async function roomOnlyGuest(body) {
  const adding = body.action === "addGuest";
  if (adding && !isAttendeeName(body.name)) throw invalid();
  const guestId = adding ? null : documentId(body.guestId);
  const sourceId = adding ? null : documentId(body.sourceRoomId);
  const targetId = adding || body.action === "moveGuest" ? documentId(body.roomId) : body.action === "guestDays" ? sourceId : null;
  const ids = [...new Set([sourceId, targetId].filter(Boolean))];
  await adminDb.runTransaction(async tx => {
    const snaps = await tx.getAll(...ids.map(id => adminDb.collection("rooms").doc(id)));
    const now = Date.now();
    const entries = new Map(snaps.map(snap => {
      const room = requireRoom(snap);
      return [snap.id, { ref: snap.ref, room, state: roomState(room, now) }];
    }));
    let guest = null;
    if (sourceId) {
      const source = entries.get(sourceId);
      guest = source.state.occupants.find(occupant => isRoomOnlyGuest(occupant, guestId));
      if (!guest) throw new ApiError("assignmentMismatch", 409);
      source.state.occupants = source.state.occupants.filter(occupant => occupant !== guest);
    }
    const target = entries.get(targetId);
    if (target) {
      const days = validDays(body.days ?? (guest?.days || STAY_NIGHTS));
      if (target.state.occupants.length + target.state.locks.length >= target.room.capacity) throw new ApiError("roomFull", 409);
      target.state.occupants.push(guest ? { ...guest, days } : roomOnlyOccupant(body.name, days));
    }
    for (const { ref, room, state } of entries.values()) tx.update(ref, roomUpdate(room, state));
  });
}

// Removes a legacy bed entry, only once no ticket with that ID exists.
async function evictOrphan(body) {
  const ref = roomDoc(body.roomId);
  const id = documentId(body.occupantId);
  await adminDb.runTransaction(async tx => {
    const room = requireRoom(await tx.get(ref));
    const state = roomState(room, Date.now());
    const occupant = state.occupants.find(occ => String(occ.id) === id);
    if (!occupant || occupant.roomOnly) throw new ApiError("assignmentMismatch", 409);
    const ticket = await tx.get(adminDb.collection("tickets").doc(documentId(occupant.ticketId || id)));
    const byCode = await tx.get(adminDb.collection("tickets").where("ticketID", "==", occupant.ticketID || id).limit(1));
    if (ticket.exists || !byCode.empty) throw new ApiError("assignmentMismatch", 409);
    state.occupants = state.occupants.filter(occ => occ !== occupant);
    tx.update(ref, roomUpdate(room, state));
  });
}

const HANDLERS = {
  financials: saveFinancials,
  promoterRates: savePromoterRates,
  create: createRoom,
  update: changeRoom,
  block: changeRoom,
  delete: changeRoom,
  assign: allocate,
  evict: allocate,
  days: allocate,
  addGuest: roomOnlyGuest,
  moveGuest: roomOnlyGuest,
  guestDays: roomOnlyGuest,
  evictGuest: roomOnlyGuest,
  evictOrphan,
};

export async function POST(req) {
  try {
    await authenticate(req, ["superadmin"]);
    const body = await requestBody(req);
    if (!Object.hasOwn(HANDLERS, body.action)) throw invalid();
    const result = await HANDLERS[body.action](body);
    return NextResponse.json({ success: true, ...result });
  } catch (error) { return apiError(error, req); }
}
