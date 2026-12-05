import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { apiError } from "@/lib/room-server";

const STALE_MS = 2 * 60 * 60 * 1000;
const BATCH_WRITES = 400; // Firestore allows 500 writes per batch; each ticket takes two.

// Cron: delete unpaid tickets older than two hours, with their reserved codes.
// A ticket whose checkout started within the window is still being paid for and is kept.
export async function GET(req) {
  try {
    if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const cutoff = new Date(Date.now() - STALE_MS).toISOString();
    const snapshot = await adminDb.collection("tickets").where("status", "==", "pending").where("purchaseDate", "<", cutoff).get();
    const stale = snapshot.docs.filter(doc => !(doc.data().pendingCheckoutAt > cutoff));

    for (let start = 0; start < stale.length; start += BATCH_WRITES / 2) {
      const batch = adminDb.batch();
      for (const doc of stale.slice(start, start + BATCH_WRITES / 2)) {
        batch.delete(doc.ref);
        if (doc.data().ticketID) batch.delete(adminDb.collection("ticket_codes").doc(doc.data().ticketID));
      }
      await batch.commit();
    }
    return NextResponse.json({ success: true, deleted: stale.length });
  } catch (error) {
    return apiError(error);
  }
}
