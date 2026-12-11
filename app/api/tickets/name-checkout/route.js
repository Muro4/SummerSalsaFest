import { NextResponse } from "next/server";
import Stripe from "stripe";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody, requestTime } from "@/lib/room-server";
import { isAttendeeName } from "@/lib/validation";
import { userNameChangePolicy } from "@/lib/name-change";
import { assertRenamable } from "@/lib/name-change-server";
import { deleteAt } from "@/lib/retention";
import { PROMOTER_ROLES } from "@/lib/promoter-compat";

// An attendee asks to put their own pass in someone else's name. This only opens a Stripe
// checkout for the fee: the requested name is kept on the checkout session, and the Stripe
// webhook writes it to the ticket once the payment is confirmed. Nothing changes if they do not pay.
// Promoters and admins rename from their dashboards (/api/tickets/name), where the fee is
// added to the amount owed instead.
export async function POST(req) {
  try {
    const actor = await authenticate(req);
    if ([...PROMOTER_ROLES, "superadmin"].includes(actor.role)) throw new ApiError("forbidden", 403);
    // The receipt goes to this address, as for pass purchases (/api/checkout).
    if (!actor.email || !actor.emailVerified) throw new ApiError("emailUnverified", 403);

    const body = await requestBody(req);
    const ticketId = documentId(body.ticketId);
    if (!isAttendeeName(body.name) || !Number.isFinite(body.expectedFee)) throw new ApiError("invalidInput");
    const name = body.name.trim().toUpperCase();
    const now = requestTime(body);

    const secret = process.env.STRIPE_SECRET_KEY;
    const base = process.env.NEXT_PUBLIC_BASE_URL || (process.env.NODE_ENV !== "production" ? "http://localhost:3000" : null);
    if (!secret || !base) throw new ApiError("unavailable", 503);
    const origin = new URL(base).origin;

    const ref = adminDb.collection("tickets").doc(ticketId);
    const sessionRef = adminDb.collection("checkout_sessions").doc();

    const { ticket, fee } = await adminDb.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new ApiError("ticketMissing", 404);
      const ticket = snapshot.data();
      if (ticket.userId !== actor.uid) throw new ApiError("forbidden", 403);
      assertRenamable(ticket, name);
      const policy = userNameChangePolicy(ticket.festivalYear, now);
      if (!policy.allowed) throw new ApiError("nameChangeClosed", 403);
      // The client sends the fee it showed on the pay button; never charge a different amount.
      if (policy.fee !== body.expectedFee) throw new ApiError("nameChangeFeeChanged", 409);

      tx.set(sessionRef, {
        kind: "nameChange", userId: actor.uid, ticketId, fromName: ticket.userName || "", newName: name,
        fee: policy.fee, amountTotal: Math.round(policy.fee * 100), currency: "eur", status: "pending",
        createdAt: new Date().toISOString(), deleteAt: deleteAt("checkoutSession"),
      });
      return { ticket, fee: policy.fee };
    });

    const stripe = new Stripe(secret, { apiVersion: "2023-10-16" });
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "payment",
      expires_at: Math.floor(Date.now() / 1000) + (31 * 60),
      line_items: [{
        price_data: {
          currency: "eur",
          product_data: { name: "Pass name change", description: `${ticket.passType} | ID: ${ticket.ticketID} | New attendee: ${name}` },
          unit_amount: Math.round(fee * 100),
        },
        quantity: 1,
      }],
      success_url: `${origin}/account?nameChange=${sessionRef.id}`,
      cancel_url: `${origin}/account`,
      metadata: { checkoutSessionId: sessionRef.id, kind: "nameChange" },
      customer_email: actor.email,
    });

    await sessionRef.update({ stripeSessionId: session.id });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    return apiError(error, req);
  }
}
