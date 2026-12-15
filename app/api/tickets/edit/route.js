import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody, requestTime, requireRoom } from "@/lib/room-server";
import { PASS_TYPES, commissionFor } from "@/lib/passes";
import { STAY_NIGHTS, canBookRooms, promoterRate, occupantFor, roomOpenTo, roomState, roomUpdate } from "@/lib/rooms";
import { passPriceAt, ticketEditsOpen } from "@/lib/ticket-edit";

// A promoter changes the pass type or the accommodation of a pass they registered,
// until the edit deadline (lib/ticket-edit). Prices and commission are recomputed here:
// - pass type: the new pass's price on the day of the change, and its commission;
// - accommodation: the chosen room's current promoter price for the guest's nights.

const roomRef = id => adminDb.collection("rooms").doc(id);
const holdsTicket = (occupant, id, code) => !!occupant && typeof occupant === "object" && (occupant.ticketId === id || occupant.id === id || (!!code && occupant.id === code));

function changePass(tx, ref, ticket, passType, now, room) {
  const update = { passType, price: passPriceAt(passType, now), commission: commissionFor(passType) };
  tx.update(ref, update);
  // Keep the hotel allocation lists showing the right pass.
  const occupants = room?.exists ? room.data().occupants || [] : [];
  if (occupants.some(occupant => holdsTicket(occupant, ref.id, ticket.ticketID))) {
    tx.update(room.ref, { occupants: occupants.map(occupant => holdsTicket(occupant, ref.id, ticket.ticketID) ? { ...occupant, passType } : occupant) });
  }
  return update;
}

function moveGuest(tx, ref, ticket, source, target, actor) {
  const clock = Date.now(); // Room holds always expire on the real clock.
  let room = null;
  const days = ticket.days > 0 ? ticket.days : STAY_NIGHTS;
  if (target) {
    room = requireRoom(target);
    if (!roomOpenTo(room, actor.uid)) throw new ApiError("roomBlocked", 409);
    const state = roomState(room, clock);
    if (state.occupants.length + state.locks.length >= room.capacity) throw new ApiError("roomFull", 409);
    state.occupants.push(occupantFor(ref.id, ticket, days));
    tx.update(target.ref, roomUpdate(room, state));
  }
  if (source?.exists) {
    const state = roomState(source.data(), clock);
    if (state.occupants.some(occupant => holdsTicket(occupant, ref.id, ticket.ticketID))) {
      state.occupants = state.occupants.filter(occupant => !holdsTicket(occupant, ref.id, ticket.ticketID));
      tx.update(source.ref, roomUpdate(source.data(), state));
    }
  }
  const update = {
    roomId: target ? target.id : null,
    accommodation: room?.hotelId || "None",
    days: room ? days : 0,
    accommodationPrice: room ? days * promoterRate(room) : 0,
  };
  tx.update(ref, update);
  return update;
}

export async function POST(req) {
  try {
    const actor = await authenticate(req, ["promoter", "superadmin"]);
    const body = await requestBody(req);
    const ref = adminDb.collection("tickets").doc(documentId(body.ticketId));
    if (body.action === "passType" ? !PASS_TYPES.includes(body.passType) : body.action !== "room") throw new ApiError("invalidInput");
    // Without accommodation access a promoter's existing stays are frozen: only an admin changes them.
    if (body.action === "room" && !canBookRooms(actor)) throw new ApiError("noAccommodationAccess", 403);
    const targetId = body.action === "room" && body.roomId !== null ? documentId(body.roomId) : null;
    const now = requestTime(body);

    const ticket = await adminDb.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new ApiError("ticketMissing", 404);
      const ticket = snapshot.data();
      if (ticket.userId !== actor.uid || !ticket.promoterId) throw new ApiError("forbidden", 403);
      if (ticket.status !== "active") throw new ApiError("ticketEditInactive", 409);
      if (!ticketEditsOpen(ticket.festivalYear, now)) throw new ApiError("ticketEditClosed", 403);

      // All reads must precede writes inside a Firestore transaction.
      const sourceId = ticket.roomId ? String(ticket.roomId) : null;
      if (body.action === "passType") {
        if (body.passType === ticket.passType) return {};
        const room = sourceId ? await tx.get(roomRef(sourceId)) : null;
        return changePass(tx, ref, ticket, body.passType, now, room);
      }
      if (targetId === sourceId) return {};
      const [source, target] = await Promise.all([sourceId, targetId].map(id => id ? tx.get(roomRef(id)) : null));
      return moveGuest(tx, ref, ticket, source, target, actor);
    });

    return NextResponse.json({ success: true, ticket });
  } catch (error) {
    return apiError(error, req);
  }
}
