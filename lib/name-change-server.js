import "server-only";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError } from "@/lib/room-server";
import { NAME_CHANGE_LIMIT, nameChangeFees } from "@/lib/name-change";

const holdsTicket = (occupant, ticketId) => !!occupant && typeof occupant === "object" && (occupant.ticketId === ticketId || occupant.id === ticketId);

// The checks every pass-owner change makes, whoever asks for it.
export function assertRenamable(ticket, name) {
  if (ticket.status !== "active") throw new ApiError("nameChangeInactive", 409);
  if (name === ticket.userName) throw new ApiError("nameUnchanged");
  if (Array.isArray(ticket.nameChanges) && ticket.nameChanges.length >= NAME_CHANGE_LIMIT) throw new ApiError("nameChangeLimit", 409);
}

// Writes the new owner inside a transaction: the ticket, its change log and fee total, and the
// guest name in the hotel allocation. It reads the room, so call it after every other read of
// the transaction and before any write (Firestore requires all reads first).
export async function renameTicket(tx, ref, ticket, { name, fee, changedBy, changedAt, details = {} }) {
  const roomRef = ticket.roomId ? adminDb.collection("rooms").doc(String(ticket.roomId)) : null;
  const room = roomRef ? await tx.get(roomRef) : null;

  const history = Array.isArray(ticket.nameChanges) ? ticket.nameChanges : [];
  const entry = { from: ticket.userName || "", to: name, fee, changedAt, changedBy, ...details };
  const update = { userName: name, nameChangeFees: nameChangeFees(ticket) + fee, nameChanges: [...history, entry] };
  tx.update(ref, update);

  const occupants = room?.exists ? room.data().occupants || [] : [];
  if (occupants.some(occupant => holdsTicket(occupant, ref.id))) {
    tx.update(roomRef, { occupants: occupants.map(occupant => holdsTicket(occupant, ref.id) ? { ...occupant, name } : occupant) });
  }
  return update;
}

// Finishes a paid name-change checkout (/api/tickets/name-checkout) inside a transaction that has
// already read the checkout session and checked it was paid for the right amount. Both the Stripe
// webhook and the attendee's return from Stripe call this; the first one to run applies the change.
export async function completeNameChange(tx, sessionRef, checkout, extra = {}) {
  const ticketRef = adminDb.collection("tickets").doc(String(checkout.ticketId));
  const snapshot = await tx.get(ticketRef);
  const ticket = snapshot.data();
  // Checked in, cancelled or no longer theirs since the checkout opened: left for a refund.
  if (!snapshot.exists || ticket.userId !== checkout.userId || ticket.status !== "active") throw new ApiError("nameChangeInactive", 409);
  const timestamp = new Date().toISOString();
  if (ticket.userName !== checkout.newName) {
    await renameTicket(tx, ticketRef, ticket, {
      name: checkout.newName, fee: checkout.fee, changedBy: checkout.userId, changedAt: timestamp,
      details: { paidOnline: true, checkoutSessionId: sessionRef.id },
    });
  }
  // A paid checkout is a payment record: clear deleteAt so the retention policy keeps it.
  tx.update(sessionRef, { status: "completed", completedAt: timestamp, deleteAt: null, ...extra });
  return { userName: checkout.newName };
}

// Whether a Stripe Checkout session paid exactly what the stored checkout asked for.
export function assertPaidAmount(checkout, session) {
  if (checkout.stripeSessionId && checkout.stripeSessionId !== session.id) throw new ApiError("paymentMismatch", 409);
  if (checkout.amountTotal !== session.amount_total || checkout.currency !== session.currency) throw new ApiError("paymentMismatch", 409);
}
