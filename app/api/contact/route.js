import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, requestBody } from "@/lib/room-server";
import { boundedText, emailAddress } from "@/lib/server-validation";

const LIMIT = 5;
const WINDOW_MS = 60 * 60 * 1000;

// Hosting proxies put the visitor's address first in x-forwarded-for.
const clientAddress = req => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";

// Public form: no login needed, so it is throttled per visitor address (stored only as a hash).
export async function POST(req) {
  try {
    if (!adminDb) throw new ApiError("unavailable", 503);
    const body = await requestBody(req);
    const message = {
      name: boundedText(body.name, 150), email: emailAddress(body.email),
      category: boundedText(body.category, 100), subject: boundedText(body.subject, 200),
      message: boundedText(body.message, 10000), status: "unread", createdAt: new Date().toISOString(),
    };
    const visitor = createHash("sha256").update(clientAddress(req)).digest("hex");
    await adminDb.runTransaction(async tx => {
      const guard = adminDb.collection("contact_guards").doc(visitor);
      const now = Date.now();
      const previous = (await tx.get(guard)).data();
      const fresh = !previous || now - previous.windowStart > WINDOW_MS;
      const count = fresh ? 0 : previous.count;
      if (count >= LIMIT) throw new ApiError("rateLimited", 429);
      tx.set(guard, { windowStart: fresh ? now : previous.windowStart, count: count + 1 });
      tx.create(adminDb.collection("contact_messages").doc(), message);
    });
    return NextResponse.json({ success: true });
  } catch (error) { return apiError(error); }
}
