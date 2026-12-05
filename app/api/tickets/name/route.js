import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody } from "@/lib/room-server";
import { isAttendeeName } from "@/lib/validation";
import { NAME_CHANGE_LIMIT, nameChangeFees, nameChangePolicy } from "@/lib/name-change";

const holdsTicket = (occupant, ticketId) => !!occupant && typeof occupant === "object" && (occupant.ticketId === ticketId || occupant.id === ticketId);

// Changes the attendee (pass owner) on an active ticket. The fee is decided here,
// from the server clock, and accumulated on the ticket so the ambassador's amount owed
// includes it. The client sends the fee it displayed; a mismatch is refused so nobody
// is charged an amount they did not confirm (e.g. when a request crosses 7 July).
// Admins (superadmin) are not charged and are not bound by the July dates: they fix names
// for the organisers, including at the check-in desk during the festival.
export async function POST(req) {
  try {
    const actor = await authenticate(req, ["ambassador", "superadmin"]);
    const body = await requestBody(req);
    const ticketId = documentId(body.ticketId);
    if (!isAttendeeName(body.name) || !Number.isFinite(body.expectedFee)) throw new ApiError("invalidInput");
    const name = body.name.trim().toUpperCase();
    const ref = adminDb.collection("tickets").doc(ticketId);
    // The dev panel's time machine only moves the browser clock. In development the
    // client sends that date so fees can be tested; production always uses the server clock.
    const devNow = process.env.NODE_ENV === "development" && typeof body.devNow === "string" ? Date.parse(body.devNow) : NaN;
    const now = Number.isFinite(devNow) ? devNow : Date.now();

    const result = await adminDb.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new ApiError("ticketMissing", 404);
      const ticket = snapshot.data();
      if (actor.role !== "superadmin" && ticket.userId !== actor.uid) throw new ApiError("forbidden", 403);
      if (ticket.status !== "active") throw new ApiError("nameChangeInactive", 409);
      if (name === ticket.userName) throw new ApiError("nameUnchanged");
      const history = Array.isArray(ticket.nameChanges) ? ticket.nameChanges : [];
      if (history.length >= NAME_CHANGE_LIMIT) throw new ApiError("nameChangeLimit", 409);
      const byAdmin = actor.role === "superadmin";
      const policy = byAdmin ? { allowed: true, fee: 0 } : nameChangePolicy(ticket.festivalYear, now);
      if (!policy.allowed) throw new ApiError("nameChangeClosed", 403);
      if (policy.fee !== body.expectedFee) throw new ApiError("nameChangeFeeChanged", 409);

      // All reads must precede writes inside a Firestore transaction.
      const roomRef = ticket.roomId ? adminDb.collection("rooms").doc(String(ticket.roomId)) : null;
      const room = roomRef ? await tx.get(roomRef) : null;

      const entry = { from: ticket.userName || "", to: name, fee: policy.fee, changedAt: new Date(now).toISOString(), changedBy: actor.uid, ...(byAdmin ? { byAdmin: true } : {}) };
      const update = { userName: name, nameChangeFees: nameChangeFees(ticket) + policy.fee, nameChanges: [...history, entry] };
      tx.update(ref, update);

      // Keep the hotel allocation lists showing the new guest.
      const occupants = room?.exists ? room.data().occupants || [] : [];
      if (occupants.some(occupant => holdsTicket(occupant, ref.id))) {
        tx.update(roomRef, { occupants: occupants.map(occupant => holdsTicket(occupant, ref.id) ? { ...occupant, name } : occupant) });
      }
      return { ...update, fee: policy.fee };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return apiError(error);
  }
}
