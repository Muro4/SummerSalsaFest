import "server-only";
import { after } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { deleteAt } from "@/lib/retention";

// Security monitoring (audit 4.3).
//
// Every refused API request (401, 403, 429, 400, 413, 5xx), every App Check problem while it is
// not enforced and every CSP violation is
//   1. logged as one JSON line starting with {"type":"security_event"...}, searchable in Vercel's
//      logs (which keep only about an hour on the Hobby plan), and
//   2. counted per day, route and reason in security_stats, so the daily digest
//      (/api/security/digest) and the superadmin health check can show trends and send alerts.
// Nothing personal is stored: no addresses, user ids or request bodies.

const SHARDS = 10; // A Firestore document takes about one write per second; spread the counters.
const MAX_WRITES_PER_MINUTE = 600; // Per server instance, so a flood cannot multiply database writes.

let minute = 0;
let writes = 0;
let dropped = 0;

export const statsDay = (time = Date.now()) => new Date(time).toISOString().slice(0, 10);
const routeKey = route => String(route || "unknown").replace(/^\/+/, "").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 60) || "unknown";
const reasonKey = (status, code) => `${status}_${String(code || "none").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40)}`;

// Statuses that are normal outcomes rather than signs of probing or failure.
const ROUTINE = new Set([404, 409]);
export const isMonitoredStatus = status => status >= 400 && !ROUTINE.has(status);

export function recordSecurityEvent({ route, status, code }) {
  console.warn(JSON.stringify({ type: "security_event", route, status, code, at: new Date().toISOString() }));
  if (!adminDb) return;

  const now = Date.now();
  if (Math.floor(now / 60_000) !== minute) {
    if (dropped) console.warn(JSON.stringify({ type: "security_event", route: "monitoring", status: "dropped", code: "countersSkipped", count: dropped }));
    minute = Math.floor(now / 60_000);
    writes = 0;
    dropped = 0;
  }
  if (writes >= MAX_WRITES_PER_MINUTE) { dropped++; return; }
  writes++;

  const day = statsDay(now);
  const write = () => adminDb.collection("security_stats").doc(`${day}_${Math.floor(Math.random() * SHARDS)}`)
    .set({ day, counts: { [routeKey(route)]: { [reasonKey(status, code)]: FieldValue.increment(1) } }, deleteAt: deleteAt("securityStats", now) }, { merge: true })
    .catch(error => console.error("Security counter not saved:", error.message));
  // after(): count once the response has been sent, so refusals are not slowed down.
  try { after(write); } catch { write(); }
}

// Daily limits per category. Crossing one triggers the digest email.
export const ALERT_THRESHOLDS = {
  unauthorized: 300,   // 401: missing, invalid or revoked sign-in tokens
  appCheckFailed: 100, // 401 from App Check once it is enforced
  forbidden: 100,      // 403: a signed-in account asking for something it may not do
  rateLimited: 100,    // 429: contact form, ticket emails, room holds
  invalidInput: 300,   // 400/413: malformed requests, often automated probing
  serverError: 10,     // 5xx: failures, including email that could not be sent
  cspViolation: 50,    // reports from browsers while the CSP is report-only
  appCheckMonitor: 200, // requests without a valid App Check token before enforcement
};

export function categoryOf(reason) {
  const [status, ...rest] = reason.split("_");
  const code = rest.join("_");
  if (code === "appCheckFailed") return "appCheckFailed";
  if (status === "report") return "cspViolation";
  if (status === "monitor") return "appCheckMonitor";
  if (status === "401") return "unauthorized";
  if (status === "403") return "forbidden";
  if (status === "429") return "rateLimited";
  if (status === "400" || status === "413") return "invalidInput";
  if (/^5\d\d$/.test(status)) return "serverError";
  return "other";
}

// Adds up one day's counter shards: totals per category, the busiest route/reason pairs, and
// the categories over their threshold.
export async function securitySummary(day) {
  const refs = Array.from({ length: SHARDS }, (_, shard) => adminDb.collection("security_stats").doc(`${day}_${shard}`));
  const snapshots = await adminDb.getAll(...refs);
  const byRoute = {};
  for (const snapshot of snapshots) {
    for (const [route, reasons] of Object.entries(snapshot.data()?.counts || {})) {
      for (const [reason, count] of Object.entries(reasons || {})) {
        if (typeof count !== "number") continue;
        const key = `${route} ${reason}`;
        byRoute[key] = (byRoute[key] || 0) + count;
      }
    }
  }
  const totals = {};
  for (const [key, count] of Object.entries(byRoute)) {
    const category = categoryOf(key.split(" ")[1]);
    totals[category] = (totals[category] || 0) + count;
  }
  const alerts = Object.entries(ALERT_THRESHOLDS)
    .filter(([category, limit]) => (totals[category] || 0) > limit)
    .map(([category, limit]) => ({ category, count: totals[category], limit }));
  const top = Object.entries(byRoute).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([key, count]) => ({ key, count }));
  return { day, totals, alerts, top };
}
