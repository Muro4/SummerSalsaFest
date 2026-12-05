// One-off: reserve every existing ticket's code in ticket_codes, so new codes
// never collide with tickets created before the reservation collection existed.
// Run once per environment, before deploying the ticket-creation change:
//   node --env-file=.env.local scripts/backfill-ticket-codes.mjs
// Safe to re-run: codes already reserved are skipped.
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/^["']|["']$/g, "").replace(/\\n/g, "\n");
initializeApp({ credential: cert({
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID,
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey,
}) });
const db = getFirestore();

const tickets = (await db.collection("tickets").get()).docs.filter(doc => doc.data().ticketID);
const codes = db.collection("ticket_codes");
let added = 0;
const clashes = [];
const claimed = new Map(); // codes reserved earlier in this run

for (let start = 0; start < tickets.length; start += 400) {
  const chunk = tickets.slice(start, start + 400);
  const existing = await db.getAll(...chunk.map(doc => codes.doc(doc.data().ticketID)));
  const batch = db.batch();
  chunk.forEach((doc, index) => {
    const reserved = existing[index];
    const code = doc.data().ticketID;
    const owner = reserved.exists ? reserved.data().ticketId : claimed.get(code);
    if (!owner) { batch.set(reserved.ref, { ticketId: doc.id }); claimed.set(code, doc.id); added++; }
    else if (owner !== doc.id) clashes.push(`${code}: ${doc.id} vs ${owner}`);
  });
  await batch.commit();
}

console.log(`${tickets.length} tickets checked, ${added} codes reserved.`);
if (clashes.length) console.log(`Codes shared by two tickets (check by hand):\n${clashes.join("\n")}`);
