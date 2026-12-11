import { NextResponse } from "next/server";
import Stripe from "stripe";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, documentId } from "@/lib/room-server";
import { completeNameChange } from "@/lib/name-change-server";

export async function POST(req) {
  try {
    if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) throw new ApiError("unavailable", 503);
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2023-10-16" });
    let event;
    
    try {
      event = stripe.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET);
    } catch { 
      throw new ApiError("invalidSignature", 400); 
    }
    
    const validEvents = [
      "checkout.session.completed", 
      "checkout.session.async_payment_succeeded",
      "checkout.session.expired" // PHASE 1 FIX: Listen for expired sessions
    ];
    
    if (!validEvents.includes(event.type)) return NextResponse.json({ received: true });
    
    const session = event.data.object;
    if (!session.metadata?.checkoutSessionId) return NextResponse.json({ received: true });
    const id = documentId(session.metadata.checkoutSessionId);

    // PHASE 1 FIX: Handle Session Expiry to prevent cart locking
    if (event.type === "checkout.session.expired") {
      await adminDb.runTransaction(async tx => {
        const ref = adminDb.collection("checkout_sessions").doc(id);
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) return;
        
        const checkout = snapshot.data();
        if (checkout.status !== "pending") return;
        // An unpaid name change leaves the pass as it was.
        if (checkout.kind === "nameChange") {
          tx.update(ref, { status: "expired", updatedAt: new Date().toISOString() });
          return;
        }

        const tickets = await tx.getAll(...checkout.ticketIds.map(ticketId => adminDb.collection("tickets").doc(ticketId)));
        for (const ticket of tickets) {
          // Delete abandoned tickets, unless the buyer has since started a newer checkout for them.
          const data = ticket.data();
          if (!ticket.exists || data.status !== "pending" || data.pendingCheckoutId !== id) continue;
          tx.delete(ticket.ref);
          if (data.ticketID) tx.delete(adminDb.collection("ticket_codes").doc(data.ticketID));
        }
        tx.update(ref, { status: "expired", updatedAt: new Date().toISOString() });
      });
      return NextResponse.json({ received: true });
    }
    
    if (session.payment_status !== "paid") return NextResponse.json({ received: true });
    
    // Handle successful payment
    try {
        await adminDb.runTransaction(async tx => {
          const ref = adminDb.collection("checkout_sessions").doc(id);
          const snapshot = await tx.get(ref);
          if (!snapshot.exists) throw new ApiError("sessionMissing", 404);
          
          const checkout = snapshot.data();
          if (checkout.status === "completed") return;
          
          // PHASE 1 FIX: Safe session ID check to prevent race conditions
          if (checkout.stripeSessionId && checkout.stripeSessionId !== session.id) {
             throw new ApiError("paymentMismatch", 409);
          }
          
          if (checkout.amountTotal !== session.amount_total || checkout.currency !== session.currency) {
             throw new ApiError("paymentMismatch", 409);
          }

          // A paid name change: only now does the pass get the new name.
          // A change it cannot apply is logged below for a refund.
          if (checkout.kind === "nameChange") {
            await completeNameChange(tx, ref, checkout, { stripeEventId: event.id });
            return;
          }

          const tickets = await tx.getAll(...checkout.ticketIds.map(ticketId => adminDb.collection("tickets").doc(ticketId)));
          for (const ticket of tickets) {
            if (!ticket.exists || ticket.data().userId !== checkout.userId || !["pending", "active", "used"].includes(ticket.data().status)) {
                throw new ApiError("invalidStatus", 409);
            }
          }
          
          const timestamp = new Date().toISOString();
          for (const ticket of tickets) {
            if (ticket.data().status === "pending") {
              // PHASE 2 FIX: Find the locked price from the checkout session
              const lockedPriceData = checkout.lockedPrices?.find(p => p.id === ticket.id);
              const finalPrice = lockedPriceData ? lockedPriceData.price : ticket.data().price;

              tx.update(ticket.ref, { 
                status: "active", 
                price: finalPrice, // Apply the exact price charged
                paymentConfirmedAt: timestamp,
                checkoutSessionId: id
              });
            }
          }
          
          // A paid checkout is a payment record: clear deleteAt so the retention policy keeps it.
          tx.update(ref, { status: "completed", completedAt: timestamp, stripeEventId: event.id, deleteAt: null });
        });
    } catch (txError) {
        // PHASE 1 FIX: Catch and Log Silent Webhook Failures
        if (txError instanceof ApiError) {
            await adminDb.collection("failed_payments_review").add({
                error: txError.message,
                checkoutSessionId: id,
                stripeSessionId: session.id,
                amount: session.amount_total,
                currency: session.currency || null,
                paymentStatus: session.payment_status || null,
                stripeEventId: event.id,
                eventType: event.type,
                timestamp: new Date().toISOString(),
                // Only identifiers: the full event (customer name, email, address) stays in the Stripe Dashboard.
            });
            
            // Return 200 so Stripe doesn't infinitely retry a logical error (like an already finalized cart)
            return NextResponse.json({ received: true, errorLogged: true });
        }
        throw txError; // Throw unknown errors to trigger a retry
    }
    
    return NextResponse.json({ received: true });
  } catch (error) { 
    return apiError(error, req); 
  }
}