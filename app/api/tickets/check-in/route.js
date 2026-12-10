import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody } from "@/lib/room-server";
import { getActiveFestivalYear } from "@/lib/utils";

// Marks an active ticket of the coming festival as used. The transaction makes a
// second scan of the same ticket (e.g. on two phones at once) fail instead of passing twice.
export async function POST(req) {
  try {
    const actor = await authenticate(req, ["scanner", "admin", "superadmin"]);
    const body = await requestBody(req);
    const ref = adminDb.collection("tickets").doc(documentId(body.ticketId));

    const checkInTime = await adminDb.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new ApiError("ticketMissing", 404);
      const ticket = snapshot.data();
      if (Number(ticket.festivalYear) !== getActiveFestivalYear()) throw new ApiError("ticketWrongYear", 409);
      if (ticket.status === "used") throw new ApiError("ticketUsed", 409);
      if (ticket.status !== "active") throw new ApiError("ticketInactive", 409);
      const time = new Date().toISOString();
      tx.update(ref, { status: "used", checkInTime: time, checkedInBy: actor.uid });
      return time;
    });

    return NextResponse.json({ success: true, checkInTime });
  } catch (error) {
    return apiError(error, req);
  }
}
