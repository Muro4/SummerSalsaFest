import { NextResponse } from "next/server";
import { sendMail } from "@/lib/mailer";
import { legalUrls } from "@/lib/legal-links";
import { apiError, authenticate, requestBody } from "@/lib/room-server";
import { emailAddress, boundedText, escapeHtml } from "@/lib/server-validation";

export async function POST(req) {
  try {
    await authenticate(req, ["admin", "superadmin"]);
    const body = await requestBody(req);
    const email = emailAddress(body.email);
    const name = boundedText(body.name, 150, true);
    const subject = boundedText(body.subject, 200, true);
    const reply = boundedText(body.replyText, 10_000);
    const original = boundedText(body.originalMessage, 10_000, true);
    const legal = legalUrls("en");
    const legalHtml = `<p style="color:#64748b;font-size:12px"><a href="${escapeHtml(legal.terms)}">Terms &amp; Conditions</a> · <a href="${escapeHtml(legal.privacy)}">Privacy Policy</a></p>`;
    await sendMail({
      to: email,
      subject: `Re: ${subject} - Summer Salsa Fest`,
      text: `Hi ${name},\n\n${reply}\n\nSummer Salsa Fest\nTerms & Conditions: ${legal.terms}\nPrivacy Policy: ${legal.privacy}\n\n--\n${original.replace(/^/gm, "> ")}`,
      html: `<p>Hi <strong>${escapeHtml(name)}</strong>,</p><p style="white-space:pre-wrap">${escapeHtml(reply)}</p><p>Summer Salsa Fest</p>${legalHtml}<hr><blockquote style="white-space:pre-wrap">${escapeHtml(original)}</blockquote>`,
    });
    return NextResponse.json({ success: true });
  } catch (error) { return apiError(error, req); }
}
