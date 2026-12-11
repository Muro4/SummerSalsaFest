import { NextResponse } from "next/server";
import Stripe from "stripe";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody } from "@/lib/room-server";
import { assertPaidAmount, completeNameChange } from "@/lib/name-change-server";

// The attendee is back from Stripe after paying a name-change fee. Rather than wait for the
// webhook (which can be late, retried or, in local development, not forwarded at all), ask
// Stripe whether the session is paid and apply the change now. The webhook does the same; the
// checkout session's status makes sure only one of them applies it.
// Answers { status: "completed" | "pending" | "expired" }.
export async function POST(req) {
  try {
    const actor = await authenticate(req);
    const { checkoutId } = await requestBody(req);
    const ref = adminDb.collection("checkout_sessions").doc(documentId(checkoutId));

    const stored = await ref.get();
    const checkout = stored.data();
    if (!stored.exists || checkout.kind !== "nameChange") throw new ApiError("sessionMissing", 404);
    if (checkout.userId !== actor.uid) throw new ApiError("forbidden", 403);
    if (checkout.status === "completed") return NextResponse.json({ status: "completed", userName: checkout.newName });
    if (checkout.status !== "pending") return NextResponse.json({ status: checkout.status });
    if (!checkout.stripeSessionId) return NextResponse.json({ status: "pending" });

    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) throw new ApiError("unavailable", 503);
    const stripe = new Stripe(secret, { apiVersion: "2023-10-16" });
    const session = await stripe.checkout.sessions.retrieve(checkout.stripeSessionId);
    if (session.payment_status !== "paid") return NextResponse.json({ status: "pending" });

    try {
      const result = await adminDb.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        const current = snapshot.data();
        if (current.status === "completed") return { userName: current.newName };
        if (current.status !== "pending") throw new ApiError("invalidStatus", 409);
        assertPaidAmount(current, session);
        return completeNameChange(tx, ref, current, { confirmedOnReturn: true });
      });
      return NextResponse.json({ status: "completed", ...result });
    } catch (error) {
      // Paid but not applicable (e.g. the pass was checked in meanwhile): record it once for a refund.
      if (error instanceof ApiError) {
        await adminDb.collection("failed_payments_review").doc(`return_${ref.id}`).set({
          error: error.message, checkoutSessionId: ref.id, stripeSessionId: session.id,
          amount: session.amount_total, currency: session.currency || null, paymentStatus: session.payment_status,
          eventType: "return.nameChange", timestamp: new Date().toISOString(),
        });
      }
      throw error;
    }
  } catch (error) {
    return apiError(error, req);
  }
}
