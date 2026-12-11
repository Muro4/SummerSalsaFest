import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody, requestTime } from "@/lib/room-server";
import { isAttendeeName } from "@/lib/validation";
import { nameChangePolicy } from "@/lib/name-change";
import { assertRenamable, renameTicket } from "@/lib/name-change-server";
import { PROMOTER_ROLES } from "@/lib/promoter-compat";

// Changes the attendee (pass owner) on an active ticket. The fee is decided here,
// from the server clock, and accumulated on the ticket so the promoter's amount owed
// includes it. The client sends the fee it displayed; a mismatch is refused so nobody
// is charged an amount they did not confirm (e.g. when a request crosses 8 July).
// An admin change (superadmin, sent from the admin panel with asAdmin) is not charged and is
// not bound by the July dates: admins fix names for the organisers, including at the check-in
// desk. A superadmin using the promoter dashboard is charged like any promoter.
// Attendees who bought their own pass pay by card instead: /api/tickets/name-checkout.
export async function POST(req) {
  try {
    const actor = await authenticate(req, [...PROMOTER_ROLES, "superadmin"]);
    const body = await requestBody(req);
    const ticketId = documentId(body.ticketId);
    if (!isAttendeeName(body.name) || !Number.isFinite(body.expectedFee)) throw new ApiError("invalidInput");
    const name = body.name.trim().toUpperCase();
    const ref = adminDb.collection("tickets").doc(ticketId);
    const now = requestTime(body);
    const byAdmin = actor.role === "superadmin" && body.asAdmin === true;

    const result = await adminDb.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new ApiError("ticketMissing", 404);
      const ticket = snapshot.data();
      if (!byAdmin && ticket.userId !== actor.uid) throw new ApiError("forbidden", 403);
      assertRenamable(ticket, name);
      const policy = byAdmin ? { allowed: true, fee: 0 } : nameChangePolicy(ticket.festivalYear, now);
      if (!policy.allowed) throw new ApiError("nameChangeClosed", 403);
      if (policy.fee !== body.expectedFee) throw new ApiError("nameChangeFeeChanged", 409);

      const update = await renameTicket(tx, ref, ticket, {
        name, fee: policy.fee, changedBy: actor.uid, changedAt: new Date(now).toISOString(),
        details: byAdmin ? { byAdmin: true } : {},
      });
      return { ...update, fee: policy.fee };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return apiError(error, req);
  }
}
