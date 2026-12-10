import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authorizeJob } from "@/lib/room-server";
import { securitySummary, statsDay } from "@/lib/monitoring";
import { deleteAt } from "@/lib/retention";
import { escapeHtml } from "@/lib/server-validation";

const DAY = 24 * 60 * 60 * 1000;

// Daily security digest (audit 4.3), run by Vercel Cron each morning (vercel.json) or by a
// superadmin by hand. It adds up yesterday's security counters and, if any category crossed its
// threshold, emails SECURITY_ALERT_EMAIL (or the festival mailbox) once per day.
export async function GET(req) {
  try {
    await authorizeJob(req);
    if (!adminDb) throw new ApiError("unavailable", 503);
    const requested = new URL(req.url).searchParams.get("day");
    if (requested && !/^\d{4}-\d{2}-\d{2}$/.test(requested)) throw new ApiError("invalidInput");
    const day = requested || statsDay(Date.now() - DAY);
    const summary = await securitySummary(day);

    let emailed = false;
    const recipient = process.env.SECURITY_ALERT_EMAIL || process.env.EMAIL_USER;
    if (summary.alerts.length && recipient && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
      // Claim the day first, so a retried cron run does not send the same alert twice.
      try {
        await adminDb.collection("security_digests").doc(day).create({ day, alerts: summary.alerts, at: new Date(), deleteAt: deleteAt("securityDigest") });
        emailed = true;
      } catch {
        emailed = false; // Already sent for this day.
      }
      if (emailed) {
        try {
          await sendDigest(recipient, summary);
        } catch (error) {
          // Release the claim so the next run tries again.
          await adminDb.collection("security_digests").doc(day).delete().catch(() => {});
          throw error;
        }
      }
    }
    return NextResponse.json({ success: true, emailed, ...summary });
  } catch (error) {
    return apiError(error, req);
  }
}

async function sendDigest(to, { day, totals, alerts, top }) {
  const row = (a, b) => `<tr><td style="padding:2px 12px 2px 0">${escapeHtml(a)}</td><td style="text-align:right">${escapeHtml(String(b))}</td></tr>`;
  const transporter = nodemailer.createTransport({ service: "gmail", auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS } });
  await transporter.sendMail({
    from: `"Summer Salsa Fest" <${process.env.EMAIL_USER}>`,
    to,
    subject: `Security alert for ${day} - Summer Salsa Fest`,
    html: [
      `<p>Unusual activity on the website on <strong>${escapeHtml(day)}</strong> (UTC):</p>`,
      `<table>${alerts.map(a => row(`${a.category} (limit ${a.limit})`, a.count)).join("")}</table>`,
      `<p>All refused requests that day:</p><table>${Object.entries(totals).map(([k, v]) => row(k, v)).join("")}</table>`,
      `<p>Busiest routes and reasons:</p><table>${top.map(t => row(t.key, t.count)).join("")}</table>`,
      `<p>Details: the Vercel logs (search for <code>security_event</code>; they are kept only briefly) and the System Diagnostics panel in the admin dashboard.</p>`,
    ].join(""),
  });
}
