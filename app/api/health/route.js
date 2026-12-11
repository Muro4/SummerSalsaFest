import { NextResponse } from "next/server";
import Stripe from "stripe";
import { adminDb, adminAuth } from "@/lib/firebase-admin";

import { apiError, authenticate } from "@/lib/room-server";
import { securitySummary, statsDay } from "@/lib/monitoring";
import { mailConfigured, mailReplyTo } from "@/lib/mailer";

export async function GET(req) {
  try { await authenticate(req, ["superadmin"]); } catch (error) { return apiError(error, req); }
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // UPDATED: Added new checks and spaced out the keys for better UI readability
  const results = {
    "Firebase Auth": { status: "pending", message: "Waiting..." },
    "Firebase DB": { status: "pending", message: "Waiting..." },
    "Stripe Test": { status: "pending", message: "Waiting..." },
    "Stripe Live": { status: "pending", message: "Waiting..." },
    "Stripe Webhook": { status: "pending", message: "Waiting..." },
    "Email Config": { status: "pending", message: "Waiting..." },
    "Security Today": { status: "pending", message: "Waiting..." },
    "Security Alerts": { status: "pending", message: "Waiting..." }
  };

  try {
    results["Firebase Auth"] = { status: "pass", message: "Admin Auth Operational" };

    // 2. Test Firebase DB Connection
    await adminDb.collection("settings").doc("system").get();
    results["Firebase DB"] = { status: "pass", message: "Database Read Operational" };

    // 3. Test Stripe Test Keys
    if (process.env.STRIPE_TEST_SECRET_KEY) {
      const stripeTest = new Stripe(process.env.STRIPE_TEST_SECRET_KEY, { apiVersion: '2023-10-16' });
      await stripeTest.balance.retrieve(); // A lightweight call to verify the key
      results["Stripe Test"] = { status: "pass", message: "Test Keys Valid" };
    } else {
      results["Stripe Test"] = { status: "fail", message: "Missing Test Key" };
    }

    // 4. Test Stripe Live Keys
    if (process.env.STRIPE_LIVE_SECRET_KEY) {
      const stripeLive = new Stripe(process.env.STRIPE_LIVE_SECRET_KEY, { apiVersion: '2023-10-16' });
      await stripeLive.balance.retrieve();
      results["Stripe Live"] = { status: "pass", message: "Live Keys Valid" };
    } else {
      results["Stripe Live"] = { status: "warn", message: "Missing Live Key (OK for Dev)" };
    }

    // 5. Test Stripe Webhook
    if (process.env.STRIPE_WEBHOOK_SECRET) {
      results["Stripe Webhook"] = { status: "pass", message: "Webhook Secret Configured" };
    } else {
      results["Stripe Webhook"] = { status: "fail", message: "Missing Webhook Secret (Critical for fulfillment)" };
    }

    // 6. Test Email Server Credentials
    if (mailConfigured()) {
      results["Email Config"] = { status: "pass", message: "Email sending configured" };
    } else {
      results["Email Config"] = { status: "warn", message: "Missing RESEND_API_KEY or MAIL_FROM (ticket and reply emails won't send)" };
    }

    // 7. Refused requests so far today (UTC), from the monitoring counters (lib/monitoring.js)
    try {
      const today = await securitySummary(statsDay());
      const counts = Object.entries(today.totals).sort((a, b) => b[1] - a[1]).map(([category, count]) => `${category} ${count}`);
      results["Security Today"] = today.alerts.length
        ? { status: "warn", message: `Over the daily limit: ${today.alerts.map(a => `${a.category} ${a.count}/${a.limit}`).join(", ")}` }
        : { status: "pass", message: counts.length ? counts.join(" · ") : "No refused requests today" };
    } catch {
      results["Security Today"] = { status: "warn", message: "Counters unavailable" };
    }

    // 8. Daily digest email: needs the cron secret and working email
    const alertMailbox = process.env.SECURITY_ALERT_EMAIL || mailReplyTo();
    results["Security Alerts"] = !process.env.CRON_SECRET
      ? { status: "warn", message: "CRON_SECRET missing: the daily digest cannot run" }
      : !(alertMailbox && mailConfigured())
        ? { status: "warn", message: "Email not configured: alerts cannot be sent" }
        : { status: "pass", message: `Daily digest alerts go to ${process.env.SECURITY_ALERT_EMAIL ? "SECURITY_ALERT_EMAIL" : "MAIL_REPLY_TO"}` };

    const allPassed = Object.values(results).every(r => r.status === "pass" || r.status === "warn");
    return NextResponse.json({ success: allPassed, results }, { status: 200 });

  } catch (error) {
    // Mark anything still pending as failed/aborted so the panel explains why it stopped
    Object.keys(results).forEach(key => {
      if (results[key].status === "pending") {
        results[key] = { status: "fail", message: "Service check failed" };
      }
    });
    return NextResponse.json({ success: false, error: "Service check failed", results }, { status: 500 });
  }
}