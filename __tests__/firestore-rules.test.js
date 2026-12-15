// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, query, where } from "firebase/firestore";

const suite = process.env.FIRESTORE_EMULATOR_HOST ? describe : describe.skip;
suite("Firestore authorization (real emulator)", () => {
  let env;
  const db = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@example.com`, ...claims }).firestore();
  const ticket = { userId: "owner", userName: "TEST DANCER", guestEmail: "owner@example.com", status: "active", roomId: null, price: 100, festivalYear: new Date().getFullYear() };
  beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: "demo-salsafest-audit", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
  });
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async context => {
      const store = context.firestore();
      for (const [uid, role] of [["owner", "user"], ["other", "user"], ["amb", "promoter"], ["amb-bg", "promoter"], ["scanner", "scanner"], ["admin", "admin"], ["root", "superadmin"]]) {
        await setDoc(doc(store, "users", uid), { uid, role, displayName: "Test User", email: `${uid}@example.com`, ...(uid === "amb" && { accommodationAccess: true }) });
      }
      await setDoc(doc(store, "tickets", "paid"), ticket);
      await setDoc(doc(store, "tickets", "pending"), { ...ticket, status: "pending" });
      await setDoc(doc(store, "rooms", "room-a"), { capacity: 2, occupants: [], locks: [] });
      await setDoc(doc(store, "settings", "system"), { salesEnabled: true });
      await setDoc(doc(store, "contact_messages", "message"), { email: "private@example.com" });
    });
  });
  afterAll(async () => { await env?.cleanup(); });

  it("prevents public and cross-owner ticket/profile reads while allowing owner queries", async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "tickets", "paid")));
    await assertFails(getDoc(doc(db("other"), "tickets", "paid")));
    await assertFails(getDoc(doc(db("other"), "users", "owner")));
    await assertFails(getDocs(collection(db("owner"), "users")));
    await assertSucceeds(getDocs(query(collection(db("owner"), "tickets"), where("userId", "==", "owner"))));
    await assertSucceeds(getDocs(collection(db("admin"), "tickets")));
  });
  it("prevents privilege escalation and accepts a legitimate signup/profile edit", async () => {
    await assertFails(updateDoc(doc(db("owner"), "users", "owner"), { role: "superadmin" }));
    await assertFails(setDoc(doc(db("new"), "users", "new"), { uid: "new", role: "superadmin", email: "new@example.com", displayName: "New User", createdAt: new Date().toISOString() }));
    await assertSucceeds(setDoc(doc(db("new"), "users", "new"), { uid: "new", role: "user", email: "new@example.com", displayName: "New User", createdAt: new Date().toISOString() }));
    await assertSucceeds(updateDoc(doc(db("owner"), "users", "owner"), { displayName: "Updated Name" }));
    // Role changes go through the audited /api/admin/changes, even for a superadmin (audit 4.1).
    await assertFails(updateDoc(doc(db("root"), "users", "owner"), { role: "promoter" }));
    await assertFails(updateDoc(doc(db("root"), "users", "owner"), { applicationStatus: "approved" }));
    await assertSucceeds(updateDoc(doc(db("root"), "users", "owner"), { displayName: "Fixed Name" }));
  });
  it("validates new profiles: sign-in email, known fields only, bounded sizes (audit F8)", async () => {
    const profile = { uid: "new", role: "user", email: "new@example.com", displayName: "New User", createdAt: new Date().toISOString() };
    await assertFails(setDoc(doc(db("new"), "users", "new"), { ...profile, email: "victim@example.com" }));
    await assertFails(setDoc(doc(db("new"), "users", "new"), { ...profile, uid: "someone-else" }));
    await assertFails(setDoc(doc(db("new"), "users", "new"), { ...profile, applicationStatus: "approved" }));
    await assertFails(setDoc(doc(db("new"), "users", "new"), { ...profile, extra: "x" }));
    await assertFails(setDoc(doc(db("new"), "users", "new"), { ...profile, displayName: "x".repeat(151) }));
    await assertFails(setDoc(doc(db("new"), "users", "other-id"), { ...profile, uid: "other-id" }));
    // Google sign-in writes the same fields.
    await assertSucceeds(setDoc(doc(db("new"), "users", "new"), { ...profile, displayName: "Dancer" }));
  });
  it("lets only promoters set their public name, with bounded profile fields", async () => {
    await assertFails(updateDoc(doc(db("owner"), "users", "owner"), { promoterDisplayName: "Nickname" }));
    await assertSucceeds(updateDoc(doc(db("amb"), "users", "amb"), { promoterDisplayName: "Salsa Crew" }));
    await assertFails(updateDoc(doc(db("amb"), "users", "amb"), { promoterDisplayName: "x".repeat(81) }));
    await assertFails(updateDoc(doc(db("owner"), "users", "owner"), { displayName: "x".repeat(151) }));
    await assertFails(updateDoc(doc(db("owner"), "users", "owner"), { applicationNotified: "yes" }));
    await assertSucceeds(updateDoc(doc(db("owner"), "users", "owner"), { applicationNotified: true }));
    await assertFails(updateDoc(doc(db("owner"), "users", "owner"), { email: "victim@example.com" }));
  });
  it("blocks forged tickets, free payments, ownership transfers and paid deletions", async () => {
    await assertFails(setDoc(doc(db("owner"), "tickets", "forged"), ticket));
    for (const data of [{ status: "active" }, { price: 0 }, { userId: "other" }, { emailSentCount: 20 }]) {
      await assertFails(updateDoc(doc(db("owner"), "tickets", "pending"), data));
    }
    await assertFails(deleteDoc(doc(db("owner"), "tickets", "paid")));
    await assertSucceeds(deleteDoc(doc(db("owner"), "tickets", "pending")));
  });
  it("lets no browser write a ticket: staff edits go through the audited API (audit F7, 4.1)", async () => {
    const edits = [
      { status: "used", checkInTime: new Date().toISOString() }, { status: "active" }, { status: "pending" },
      { passType: "Performers Pass", price: 90, commission: 5 }, { roomId: "room-a" }, { price: 0 }, { userId: "other" },
    ];
    for (const uid of ["scanner", "admin", "root"]) {
      for (const data of edits) await assertFails(updateDoc(doc(db(uid), "tickets", "paid"), data));
      await assertFails(updateDoc(doc(db(uid), "tickets", "pending"), { status: "active" }));
      await assertFails(deleteDoc(doc(db(uid), "tickets", "paid")));
    }
  });
  it("keeps the audit log readable by superadmins only and writable by no browser (audit 4.1)", async () => {
    await env.withSecurityRulesDisabled(async context => setDoc(doc(context.firestore(), "audit_log", "entry"), { action: "user.role", actor: { uid: "root" } }));
    await assertSucceeds(getDoc(doc(db("root"), "audit_log", "entry")));
    await assertSucceeds(getDocs(collection(db("root"), "audit_log")));
    for (const uid of ["owner", "amb", "scanner", "admin"]) await assertFails(getDoc(doc(db(uid), "audit_log", "entry")));
    for (const uid of ["owner", "admin", "root"]) {
      await assertFails(setDoc(doc(db(uid), "audit_log", "forged"), { action: "user.role" }));
      await assertFails(updateDoc(doc(db(uid), "audit_log", "entry"), { action: "nothing" }));
      await assertFails(deleteDoc(doc(db(uid), "audit_log", "entry")));
    }
  });
  it("protects room capacity, internal guards, hotel financials and system settings", async () => {
    await assertSucceeds(getDoc(doc(db("amb"), "rooms", "room-a")));
    await assertFails(getDoc(doc(db("owner"), "rooms", "room-a")));
    // Promoters read rooms only once an admin enabled accommodation for them, and cannot enable it themselves.
    await assertFails(getDoc(doc(db("amb-bg"), "rooms", "room-a")));
    await assertFails(updateDoc(doc(db("amb-bg"), "users", "amb-bg"), { accommodationAccess: true }));
    await assertFails(updateDoc(doc(db("root"), "users", "amb-bg"), { accommodationAccess: true }));
    await assertFails(updateDoc(doc(db("root"), "rooms", "room-a"), { capacity: 100 }));
    for (const name of ["room_drafts", "checkout_sessions", "ticket_codes", "login_guards", "ticket_email_guards", "ticket_email_quotas", "contact_guards", "ticket_purchase_guards", "security_stats", "security_digests"]) {
      await assertFails(setDoc(doc(db("root"), name, "attack"), { status: "completed" }));
    }
    await assertFails(getDoc(doc(db("amb"), "settings", "hotel_deposits")));
    await assertFails(updateDoc(doc(db("owner"), "settings", "system"), { salesEnabled: false }));
    await assertSucceeds(updateDoc(doc(db("root"), "settings", "system"), { salesEnabled: false }));
  });
  it("keeps contact messages away from regular users and blocks client-side creation", async () => {
    await assertFails(getDoc(doc(db("owner"), "contact_messages", "message")));
    await assertFails(setDoc(doc(db("owner"), "contact_messages", "spam"), { message: "spam" }));
    await assertFails(setDoc(doc(db("root"), "contact_messages", "spam"), { message: "spam" }));
  });

  it("limits users, tickets and contact messages to the roles that need them (audit F1)", async () => {
    for (const uid of ["amb", "scanner"]) {
      await assertFails(getDocs(collection(db(uid), "users")));
      await assertFails(getDoc(doc(db(uid), "users", "owner")));
      await assertFails(getDoc(doc(db(uid), "contact_messages", "message")));
      await assertFails(getDocs(collection(db(uid), "contact_messages")));
    }
    await assertFails(updateDoc(doc(db("amb"), "contact_messages", "message"), { status: "read" }));
    await assertFails(deleteDoc(doc(db("amb"), "contact_messages", "message")));
    // Promoters read only their own passes.
    await assertFails(getDocs(collection(db("amb"), "tickets")));
    await assertFails(getDoc(doc(db("amb"), "tickets", "paid")));
    await assertSucceeds(getDocs(query(collection(db("amb"), "tickets"), where("userId", "==", "amb"))));
    // Every role still reads its own profile.
    for (const uid of ["owner", "amb", "scanner", "admin", "root"]) await assertSucceeds(getDoc(doc(db(uid), "users", uid)));
  });

  it("keeps what each staff screen needs: scanner lookup, admin lists, inbox, rooms", async () => {
    await assertSucceeds(getDocs(query(collection(db("scanner"), "tickets"), where("ticketID", "==", "ABC123"))));
    await assertSucceeds(getDoc(doc(db("scanner"), "tickets", "paid")));
    for (const uid of ["admin", "root"]) {
      await assertSucceeds(getDocs(collection(db(uid), "users")));
      await assertSucceeds(getDocs(query(collection(db(uid), "tickets"), where("festivalYear", "==", ticket.festivalYear))));
      await assertSucceeds(getDocs(query(collection(db(uid), "contact_messages"), where("status", "==", "unread"))));
    }
    await assertSucceeds(updateDoc(doc(db("root"), "contact_messages", "message"), { status: "read" }));
    await assertSucceeds(deleteDoc(doc(db("root"), "contact_messages", "message")));
    await assertSucceeds(getDocs(collection(db("amb"), "rooms")));
    await assertSucceeds(getDocs(collection(db("root"), "rooms")));
    for (const uid of ["scanner", "admin"]) await assertFails(getDoc(doc(db(uid), "rooms", "room-a")));
  });

  it("lets a user apply as a promoter once, and only a superadmin decide (audit F2)", async () => {
    const application = { userId: "owner", name: "Test Dancer", email: "owner@example.com", phone: "", pitch: "Festival dancer", mainStyle: "salsa", status: "pending", createdAt: new Date().toISOString() };
    await assertFails(setDoc(doc(db("other"), "promoter_requests", "owner"), application));
    await assertFails(setDoc(doc(db("owner"), "promoter_requests", "owner"), { ...application, status: "approved" }));
    await assertFails(setDoc(doc(db("owner"), "promoter_requests", "owner"), { ...application, role: "promoter" }));
    await assertFails(setDoc(doc(db("owner"), "promoter_requests", "owner"), { ...application, pitch: "x".repeat(2001) }));
    await assertSucceeds(setDoc(doc(db("owner"), "promoter_requests", "owner"), application));
    await assertSucceeds(getDoc(doc(db("owner"), "promoter_requests", "owner")));
    await assertFails(getDoc(doc(db("other"), "promoter_requests", "owner")));
    await assertFails(getDoc(doc(db("amb"), "promoter_requests", "owner")));
    await assertFails(updateDoc(doc(db("owner"), "promoter_requests", "owner"), { status: "approved" }));
    await assertFails(setDoc(doc(db("owner"), "promoter_requests", "owner"), application));
    // The decision goes through the audited /api/admin/applications; the inbox may still add replies.
    await assertSucceeds(getDocs(collection(db("root"), "promoter_requests")));
    await assertFails(updateDoc(doc(db("root"), "promoter_requests", "owner"), { status: "approved" }));
    await assertFails(updateDoc(doc(db("root"), "users", "owner"), { role: "promoter", applicationStatus: "approved", promoterDisplayName: "Test Dancer" }));
    await assertSucceeds(updateDoc(doc(db("root"), "promoter_requests", "owner"), { adminReplies: [{ text: "Welcome", repliedAt: new Date().toISOString() }], repliedAt: new Date().toISOString() }));
    await assertSucceeds(deleteDoc(doc(db("root"), "promoter_requests", "owner")));
  });
});
