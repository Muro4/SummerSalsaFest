import "server-only";
import { adminAppCheck } from "@/lib/firebase-admin";
import { ApiError } from "@/lib/room-server";
import { recordSecurityEvent } from "@/lib/monitoring";

// Firebase App Check for public API routes: the browser sends a short-lived token, issued by
// Firebase after reCAPTCHA Enterprise judged the visitor, proving the request comes from our own
// site rather than a script calling the API directly.
//
// Rollout, like the CSP: by default this only LOGS requests without a valid token
// ("App Check: ..." lines in the Vercel function logs). Once the logs show that real visitors
// send valid tokens, set APP_CHECK_ENFORCE=true and such requests are refused.
export const appCheckEnforced = () => process.env.APP_CHECK_ENFORCE === "true";

export async function verifyAppCheck(req, route) {
  const enforce = appCheckEnforced();
  const token = req.headers.get("x-firebase-appcheck");
  let problem = null;
  if (!token) problem = "missing token";
  else if (!adminAppCheck) problem = "verifier unavailable";
  else {
    try { await adminAppCheck.verifyToken(token); }
    catch { problem = "invalid token"; }
  }
  if (!problem) return true;
  if (!enforce) {
    console.warn(`App Check (not enforced): ${problem} on ${route}`);
    // Counted so the health check shows whether real visitors already send valid tokens.
    recordSecurityEvent({ route, status: "monitor", code: `appCheck ${problem}` });
    return false;
  }
  // Without the Admin SDK nothing can be verified: fail closed, as the other routes do.
  if (problem === "verifier unavailable") throw new ApiError("unavailable", 503);
  throw new ApiError("appCheckFailed", 401);
}
