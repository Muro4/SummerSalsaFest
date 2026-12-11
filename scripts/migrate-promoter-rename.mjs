// One-off: rename the stored "ambassador" data to "promoter".
//
//   node --env-file=.env.local scripts/migrate-promoter-rename.mjs --dry-run   # count only
//   node --env-file=.env.local scripts/migrate-promoter-rename.mjs             # write
//
// Rollout order (see the rename plan):
//   1. Deploy the code and firestore.rules that accept BOTH names (Phase A).
//   2. Run this script, dry-run first, then for real. It is safe to re-run: documents that no
//      longer hold an old name are skipped, and a re-run after success reports 0 left to change.
//   3. Phase B: remove lib/promoter-compat.js, the 'ambassador' role in firestore.rules and the
//      legacy ambassador_requests block.
//
// What changes:
//   users/{id}                   role "ambassador" -> "promoter"; ambassadorDisplayName -> promoterDisplayName
//   ambassador_requests/{id}     copied to promoter_requests/{id}, then deleted (a copy is kept if one exists)
//   tickets/{id}                 ambassadorId/ambassadorName -> promoterId/promoterName
//   rooms/{id}                   ambassadorRate -> promoterRate; occupants[].ambassadorId/Name -> promoterId/Name
//   settings/hotel_financials    {hotel}.ambassadorRate -> promoterRate
// audit_log is append-only and is left as it is: old entries keep the old wording.
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const DRY_RUN = process.argv.includes("--dry-run");

const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/^["']|["']$/g, "").replace(/\\n/g, "\n");
initializeApp({ credential: cert({
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID,
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey,
}) });
const db = getFirestore();

const has = (data, key) => data[key] !== undefined;

// Commits writes in chunks below the 500-operation batch limit.
const writes = [];
const queue = (op) => writes.push(op);
async function flush() {
  if (DRY_RUN) return;
  for (let start = 0; start < writes.length; start += 400) {
    const batch = db.batch();
    writes.slice(start, start + 400).forEach(op => op(batch));
    await batch.commit();
  }
}

const counts = {};
const count = (name, n = 1) => { counts[name] = (counts[name] || 0) + n; };

// users
for (const doc of (await db.collection("users").get()).docs) {
  const data = doc.data();
  const update = {};
  if (data.role === "ambassador") update.role = "promoter";
  if (has(data, "ambassadorDisplayName")) {
    // An already-set promoterDisplayName wins; the old field is removed either way.
    if (!has(data, "promoterDisplayName")) update.promoterDisplayName = data.ambassadorDisplayName;
    update.ambassadorDisplayName = FieldValue.delete();
  }
  if (!Object.keys(update).length) continue;
  if (update.role) count("users.role");
  if (has(data, "ambassadorDisplayName")) count("users.displayName");
  queue(batch => batch.update(doc.ref, update));
}

// ambassador_requests -> promoter_requests
for (const doc of (await db.collection("ambassador_requests").get()).docs) {
  const target = db.collection("promoter_requests").doc(doc.id);
  const existing = await target.get();
  count(existing.exists ? "applications.alreadyCopied" : "applications.copied");
  if (!existing.exists) queue(batch => batch.set(target, doc.data()));
  queue(batch => batch.delete(doc.ref));
}

// tickets
for (const doc of (await db.collection("tickets").get()).docs) {
  const data = doc.data();
  if (!has(data, "ambassadorId") && !has(data, "ambassadorName")) continue;
  const update = { ambassadorId: FieldValue.delete(), ambassadorName: FieldValue.delete() };
  if (has(data, "ambassadorId") && !has(data, "promoterId")) update.promoterId = data.ambassadorId;
  if (has(data, "ambassadorName") && !has(data, "promoterName")) update.promoterName = data.ambassadorName;
  count("tickets");
  queue(batch => batch.update(doc.ref, update));
}

// rooms (rate, and the registrant stored on every occupant)
const renameOccupant = occupant => {
  if (!occupant || (!has(occupant, "ambassadorId") && !has(occupant, "ambassadorName"))) return occupant;
  const { ambassadorId, ambassadorName, ...rest } = occupant;
  return { ...rest, promoterId: rest.promoterId ?? ambassadorId ?? null, promoterName: rest.promoterName ?? ambassadorName ?? "" };
};
for (const doc of (await db.collection("rooms").get()).docs) {
  const data = doc.data();
  const update = {};
  if (has(data, "ambassadorRate")) {
    if (!has(data, "promoterRate")) update.promoterRate = data.ambassadorRate;
    update.ambassadorRate = FieldValue.delete();
    count("rooms.rate");
  }
  if (Array.isArray(data.occupants) && data.occupants.some(o => o && (has(o, "ambassadorId") || has(o, "ambassadorName")))) {
    update.occupants = data.occupants.map(renameOccupant);
    count("rooms.occupants");
  }
  if (Object.keys(update).length) queue(batch => batch.update(doc.ref, update));
}

// settings/hotel_financials
const financialsRef = db.collection("settings").doc("hotel_financials");
const financials = await financialsRef.get();
if (financials.exists) {
  const update = {};
  for (const [hotelId, value] of Object.entries(financials.data())) {
    if (value && typeof value === "object" && has(value, "ambassadorRate")) {
      if (!has(value, "promoterRate")) update[`${hotelId}.promoterRate`] = value.ambassadorRate;
      update[`${hotelId}.ambassadorRate`] = FieldValue.delete();
      count("hotel_financials");
    }
  }
  if (Object.keys(update).length) queue(batch => batch.update(financialsRef, update));
}

console.log(`${DRY_RUN ? "[dry run] would change" : "Changing"} ${writes.length} write operations:`);
console.log(Object.keys(counts).length ? counts : "nothing to change: no legacy ambassador data left");
await flush();
if (!DRY_RUN && writes.length) console.log("Done. Re-run with --dry-run: it should now report nothing to change.");
