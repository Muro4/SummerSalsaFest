import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody } from "@/lib/room-server";
import { audit, pick } from "@/lib/audit";

// A superadmin approves or rejects a guest-dancer (ambassador) application. The user's role,
// the application and the audit_log entry change together in one transaction.
// Approval makes a plain user an ambassador; staff accounts keep their (higher) role.
export async function POST(req) {
  try {
    const actor = await authenticate(req, ["superadmin"]);
    const body = await requestBody(req);
    const requestId = documentId(body.requestId);
    if (!["approve", "reject"].includes(body.decision)) throw new ApiError("invalidInput");
    const approve = body.decision === "approve";

    const result = await adminDb.runTransaction(async tx => {
      const requestRef = adminDb.collection("ambassador_requests").doc(requestId);
      const request = await tx.get(requestRef);
      if (!request.exists) throw new ApiError("notFound", 404);
      const application = request.data();
      // Applications are stored under the applicant's uid; anything else is not a real application.
      if (application.userId !== requestId) throw new ApiError("invalidInput");
      const userRef = adminDb.collection("users").doc(requestId);
      const user = await tx.get(userRef);
      if (!user.exists) throw new ApiError("notFound", 404);
      const profile = user.data();
      const now = new Date();

      const userUpdate = approve
        ? {
            applicationStatus: "approved",
            ambassadorDisplayName: String(application.name || profile.displayName || "").trim().slice(0, 80),
            ...((profile.role || "user") === "user" ? { role: "ambassador" } : {}),
          }
        : { applicationStatus: "rejected" };
      const requestUpdate = { status: approve ? "approved" : "declined", decidedAt: now.toISOString(), decidedBy: actor.uid };

      tx.update(userRef, userUpdate);
      tx.update(requestRef, requestUpdate);
      audit(tx, actor, {
        action: approve ? "application.approve" : "application.reject",
        collection: "ambassador_requests",
        id: requestId,
        before: { status: application.status || "pending", ...pick(profile, ["role", "applicationStatus", "ambassadorDisplayName"]) },
        after: { status: requestUpdate.status, ...userUpdate },
      }, now);
      return { status: requestUpdate.status, role: userUpdate.role || profile.role || "user" };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return apiError(error, req);
  }
}
