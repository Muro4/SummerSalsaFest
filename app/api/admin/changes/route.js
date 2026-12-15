import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody, requestTime } from "@/lib/room-server";
import { PASS_TYPES } from "@/lib/passes";
import { passTypeChange } from "@/lib/ticket-edit";
import { audit, pick } from "@/lib/audit";

// Saves the admin dashboard's staged edits: user roles and accommodation access, ticket status, pass-type corrections
// and ticket deletions. Everything is validated against current data, applied in one
// transaction and recorded in audit_log. Admins may only switch tickets between active and used.
const ROLES = ["user", "promoter", "scanner", "admin", "superadmin"];
const PAID = ["active", "used"];
// Each change writes the document plus an audit entry (and a deleted ticket frees its code),
// so 150 changes stay under Firestore's 500 writes per transaction.
const MAX_CHANGES = 150;

const invalid = () => new ApiError("invalidInput");

function parseChange(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
  const { collection } = raw;
  const change = { collection, id: documentId(raw.id) };
  if (collection === "users") {
    if (raw.deleted !== undefined || raw.status !== undefined || raw.passType !== undefined) throw invalid();
    if (raw.role === undefined && raw.accommodationAccess === undefined) throw invalid();
    if (raw.role !== undefined && !ROLES.includes(raw.role)) throw invalid();
    if (raw.accommodationAccess !== undefined && typeof raw.accommodationAccess !== "boolean") throw invalid();
    if (raw.role !== undefined) change.role = raw.role;
    if (raw.accommodationAccess !== undefined) change.accommodationAccess = raw.accommodationAccess;
  } else if (collection === "tickets") {
    if (raw.role !== undefined || raw.accommodationAccess !== undefined) throw invalid();
    if (raw.deleted === true) {
      if (raw.status !== undefined || raw.passType !== undefined) throw invalid();
      change.deleted = true;
    } else {
      if (raw.deleted !== undefined) throw invalid();
      if (raw.status !== undefined && !PAID.includes(raw.status)) throw invalid();
      if (raw.passType !== undefined && !PASS_TYPES.includes(raw.passType)) throw invalid();
      if (raw.status === undefined && raw.passType === undefined) throw invalid();
      if (raw.status !== undefined) change.status = raw.status;
      if (raw.passType !== undefined) change.passType = raw.passType;
    }
  } else {
    throw invalid();
  }
  return change;
}

export async function POST(req) {
  try {
    const actor = await authenticate(req, ["admin", "superadmin"]);
    const body = await requestBody(req);
    if (!Array.isArray(body.changes) || !body.changes.length || body.changes.length > MAX_CHANGES) throw invalid();
    const changes = body.changes.map(parseChange);
    if (new Set(changes.map(c => `${c.collection}/${c.id}`)).size !== changes.length) throw invalid();
    // Admins (not superadmins) run the check-in desk: status changes only.
    if (actor.role !== "superadmin" && changes.some(c => c.collection !== "tickets" || c.deleted || c.passType !== undefined)) {
      throw new ApiError("forbidden", 403);
    }

    const now = new Date(requestTime(body));
    const applied = await adminDb.runTransaction(async tx => {
      const refs = changes.map(c => adminDb.collection(c.collection).doc(c.id));
      const snapshots = await tx.getAll(...refs);
      let count = 0;
      changes.forEach((change, index) => {
        const snapshot = snapshots[index];
        if (!snapshot.exists) throw new ApiError("notFound", 404);
        const current = snapshot.data();
        const ref = refs[index];

        if (change.collection === "users") {
          const update = {};
          if (change.role !== undefined && (current.role || "user") !== change.role) {
            // A superadmin cannot change their own role, so the last one cannot lock everyone out.
            if (change.id === actor.uid) throw new ApiError("ownRole", 403);
            update.role = change.role;
            audit(tx, actor, { action: "user.role", collection: "users", id: change.id, before: { role: current.role || "user" }, after: { role: change.role } });
          }
          // Accommodation is off unless an admin switched it on (see canBookRooms in lib/rooms).
          if (change.accommodationAccess !== undefined && (current.accommodationAccess === true) !== change.accommodationAccess) {
            update.accommodationAccess = change.accommodationAccess;
            audit(tx, actor, { action: "user.accommodation", collection: "users", id: change.id, before: { accommodationAccess: current.accommodationAccess === true }, after: { accommodationAccess: change.accommodationAccess } });
          }
          if (!Object.keys(update).length) return;
          tx.update(ref, update);
          count++;
          return;
        }

        if (change.deleted) {
          // The room would keep a guest whose ticket no longer exists: release the bed first.
          if (current.roomId) throw new ApiError("ticketHasRoom", 409);
          tx.delete(ref);
          if (current.ticketID) tx.delete(adminDb.collection("ticket_codes").doc(String(current.ticketID)));
          audit(tx, actor, { action: "ticket.delete", collection: "tickets", id: change.id, before: pick(current, ["userId", "userName", "ticketID", "passType", "status", "price", "festivalYear"]) });
          count++;
          return;
        }

        const update = {};
        if (change.status !== undefined && change.status !== current.status) {
          // Payment only happens through Stripe: an unpaid (pending) pass cannot be marked paid here.
          if (!PAID.includes(current.status)) throw new ApiError("invalidStatus", 409);
          update.status = change.status;
        }
        if (change.passType !== undefined && change.passType !== current.passType) {
          // The price and commission come from the server's rules, never from the browser.
          Object.assign(update, passTypeChange(current, change.passType, update.status ?? current.status, now));
        }
        if (!Object.keys(update).length) return;
        tx.update(ref, update);
        audit(tx, actor, { action: "ticket.update", collection: "tickets", id: change.id, before: pick(current, Object.keys(update)), after: update });
        count++;
      });
      return count;
    });

    return NextResponse.json({ success: true, applied });
  } catch (error) {
    return apiError(error, req);
  }
}
