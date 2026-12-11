import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody } from "@/lib/room-server";
import { emailAddress } from "@/lib/server-validation";
import { deleteAt } from "@/lib/retention";
import { renderTicketPdf, ticketPdfFilename, ticketPdfLocale } from "@/lib/ticket-pdf";
import { ticketEmail } from "@/lib/ticket-email-template";

// This route sends from the festival's own mailbox, so it is bounded three ways:
// - a pass can be delivered to at most MAX_RECIPIENTS different addresses over its lifetime
//   (the address it already has does not count against that; admins are not limited);
// - every account has a daily send quota;
// - one send per pass every 30 seconds.
// The PDF is built here from the ticket in the database (lib/ticket-pdf.js); the browser only
// names the ticket, the recipient and the language, so no file from outside is ever emailed.
const MAX_RECIPIENTS = 5;
const DAILY_SENDS = { user: 10, scanner: 10, ambassador: 100, admin: 200, superadmin: 200 };
const COOLDOWN_MS = 30_000;

const lower = value => (typeof value === "string" ? value.trim().toLowerCase() : "");

export async function POST(req) {
  try {
    const actor = await authenticate(req);
    const body = await requestBody(req);
    const email = emailAddress(body.email);
    const id = documentId(body.ticket?.id);
    const locale = ticketPdfLocale(body.locale);

    const admin = ["admin", "superadmin"].includes(actor.role);
    const ref = adminDb.collection("tickets").doc(id);
    const guard = adminDb.collection("ticket_email_guards").doc(id);
    const now = Date.now();
    const day = new Date(now).toISOString().slice(0, 10);
    const quota = adminDb.collection("ticket_email_quotas").doc(`${actor.uid}_${day}`);

    // Every check and every counter moves together, before anything is sent.
    const ticket = await adminDb.runTransaction(async tx => {
      const [snapshot, previous, used] = await tx.getAll(ref, guard, quota);
      if (!snapshot.exists) throw new ApiError("ticketMissing", 404);
      const ticket = snapshot.data();
      if (ticket.userId !== actor.uid && !admin) throw new ApiError("forbidden", 403);
      if (!["active", "used"].includes(ticket.status)) throw new ApiError("paymentRequired", 409);
      if ((previous.data()?.nextAllowedAt || 0) > now) throw new ApiError("rateLimited", 429);
      const sent = used.data()?.count || 0;
      if (sent >= (DAILY_SENDS[actor.role] ?? DAILY_SENDS.user)) throw new ApiError("emailQuota", 429);

      // Addresses this pass has been delivered to. Older passes start from their stored address.
      const recipients = Array.isArray(ticket.emailRecipients)
        ? ticket.emailRecipients.map(lower)
        : [lower(ticket.guestEmail) || lower(ticket.email)].filter(Boolean);
      const isNew = !recipients.includes(email);
      if (isNew && !admin && recipients.length >= MAX_RECIPIENTS) throw new ApiError("recipientLimit", 403);

      tx.set(guard, { nextAllowedAt: now + COOLDOWN_MS, deleteAt: deleteAt("emailGuard", now) });
      tx.set(quota, { uid: actor.uid, day, count: sent + 1, deleteAt: deleteAt("emailQuota", now) });
      if (isNew || !Array.isArray(ticket.emailRecipients)) tx.update(ref, { emailRecipients: (isNew ? [...recipients, email] : recipients).slice(-20) });
      return ticket;
    });

    const pdf = renderTicketPdf(ticket, { locale });
    const message = ticketEmail(ticket, locale);
    const transporter = nodemailer.createTransport({ service: "gmail", auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS } });
    await transporter.sendMail({
      from: `"Summer Salsa Fest" <${process.env.EMAIL_USER}>`,
      replyTo: process.env.EMAIL_USER, to: email,
      subject: message.subject.replace(/[\r\n]+/g, " "),
      html: message.html,
      text: message.text,
      attachments: [{ filename: ticketPdfFilename(ticket), content: pdf, contentType: "application/pdf" }],
    });
    await adminDb.runTransaction(async tx => {
      const current = await tx.get(ref);
      if (current.exists) tx.update(ref, { emailSentCount: (current.data().emailSentCount || 0) + 1, guestEmail: email, ...(Object.hasOwn(current.data(), "email") ? { email } : {}) });
    });
    return NextResponse.json({ success: true });
  } catch (error) { return apiError(error, req); }
}
