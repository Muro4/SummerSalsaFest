import 'server-only';
import { adminDb } from "@/lib/firebase-admin";

// Privileged changes (roles, applications, ticket status, pass types, deletions) are written by
// the admin API routes only, and each one records an entry in audit_log inside the same
// transaction: the change and its log entry land together or not at all.
// The Firestore rules let superadmins read audit_log and nobody write it from a browser.
export function audit(tx, actor, { action, collection, id, before = {}, after = {} }, at = new Date()) {
  tx.create(adminDb.collection("audit_log").doc(), {
    at,
    action,
    actor: { uid: actor.uid, role: actor.role, email: actor.email || "" },
    target: { collection, id },
    before,
    after,
  });
}

// The values of `keys` in `record`, with missing ones as null, for an entry's "before".
export const pick = (record, keys) => Object.fromEntries(keys.map(key => [key, record?.[key] ?? null]));
