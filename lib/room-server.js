import { createHash, timingSafeEqual } from "node:crypto";
import 'server-only';
import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { isMonitoredStatus, recordSecurityEvent } from "@/lib/monitoring";
import { promoterDisplayNameOf } from "@/lib/promoter-compat";

export class ApiError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

export async function requestBody(req) {
  const body = await req.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError("invalidInput");
  return body;
}

export async function authenticate(req, roles) {
  const header = req.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) throw new ApiError("unauthorized", 401);
  if (!adminAuth || !adminDb) throw new ApiError("unavailable", 503);
  let token;
  try { token = await adminAuth.verifyIdToken(header.slice(7), true); }
  catch { throw new ApiError("unauthorized", 401); }
  if (token.firebase?.sign_in_provider === "anonymous") throw new ApiError("unauthorized", 401);
  const user = await adminDb.collection("users").doc(token.uid).get();
  const profile = user.data() || {};
  const actor = {
    uid: token.uid, email: token.email || "", emailVerified: token.email_verified === true,
    role: profile.role || "user", name: promoterDisplayNameOf(profile) || profile.displayName || token.email || token.uid,
  };
  if (roles && !roles.includes(actor.role)) throw new ApiError("forbidden", 403);
  return actor;
}

// Scheduled jobs (Vercel Cron) send "Authorization: Bearer <CRON_SECRET>". Without a configured
// secret no request is a cron request, so "Bearer undefined" can never match.
export function isCronRequest(req) {
  const secret = process.env.CRON_SECRET;
  if (typeof secret !== "string" || secret.length < 16) return false;
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const actual = createHash("sha256").update(req.headers.get("authorization") || "").digest();
  return timingSafeEqual(expected, actual);
}

// Cron jobs, or a superadmin running the job by hand.
export async function authorizeJob(req) {
  if (!isCronRequest(req)) await authenticate(req, ["superadmin"]);
}

// The dev panel's time machine only moves the browser clock. In development the client
// sends that date (devNow) so date rules can be tested; production always uses the server clock.
export function requestTime(body) {
  const devNow = process.env.NODE_ENV === "development" && typeof body?.devNow === "string" ? Date.parse(body.devNow) : NaN;
  return Number.isFinite(devNow) ? devNow : Date.now();
}

export function documentId(value) {
  if ((typeof value !== "string" && typeof value !== "number") || !String(value).trim() || String(value).includes("/") || String(value).length > 128 || [".", ".."].includes(String(value))) throw new ApiError("invalidInput");
  return String(value);
}

export function draftKey(uid, draftId) {
  return createHash("sha256").update(JSON.stringify([uid, documentId(draftId)])).digest("hex");
}

export function requireRoom(snapshot) {
  if (!snapshot?.exists) throw new ApiError("roomMissing", 404);
  const room = snapshot.data();
  if (!Number.isInteger(room.capacity) || room.capacity < 1) throw new ApiError("invalidCapacity", 409);
  return room;
}

// Pass the request so refusals are counted per route for monitoring (lib/monitoring.js).
export function apiError(error, req) {
  let code = "serverError";
  let status = 500;
  if (error instanceof SyntaxError) { code = "invalidInput"; status = 400; }
  else if (error instanceof ApiError) { code = error.code; status = error.status; }
  else console.error("Room/ticket operation failed:", error);
  if (isMonitoredStatus(status)) {
    let route;
    try { route = req ? new URL(req.url).pathname : undefined; } catch { route = undefined; }
    recordSecurityEvent({ route, status, code });
  }
  return NextResponse.json({ error: code }, { status });
}