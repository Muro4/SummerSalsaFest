import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody } from "@/lib/room-server";
import { renderTicketPdf, ticketPdfFilename, ticketPdfLocale } from "@/lib/ticket-pdf";

// Download a paid pass as PDF: the same server-built file that /api/send-ticket emails.
// Only the pass's owner (the buyer, or the guest dancer who registered it) and admins.
export async function POST(req) {
  try {
    const actor = await authenticate(req);
    const body = await requestBody(req);
    const id = documentId(body.id);
    const snapshot = await adminDb.collection("tickets").doc(id).get();
    if (!snapshot.exists) throw new ApiError("ticketMissing", 404);
    const ticket = snapshot.data();
    if (ticket.userId !== actor.uid && !["admin", "superadmin"].includes(actor.role)) throw new ApiError("forbidden", 403);
    if (!["active", "used"].includes(ticket.status)) throw new ApiError("paymentRequired", 409);

    const pdf = renderTicketPdf(ticket, { locale: ticketPdfLocale(body.locale) });
    return new Response(pdf, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${ticketPdfFilename(ticket)}"`,
        "Content-Length": String(pdf.length),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return apiError(error, req);
  }
}
