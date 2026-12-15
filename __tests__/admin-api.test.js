// @vitest-environment node
// Audit 4.1: privileged changes go through the admin API, are validated on the server and
// leave an audit_log entry (who, what, before, after) in the same transaction.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFirestore } from "./helpers/memory-firestore";

const state = vi.hoisted(() => ({ db: null, verify: vi.fn() }));
vi.mock("@/lib/firebase-admin", () => ({ get adminDb() { return state.db; }, adminAuth: { verifyIdToken: state.verify } }));
import { POST as changes } from "@/app/api/admin/changes/route";
import { POST as applications } from "@/app/api/admin/applications/route";
import { passPriceAt } from "@/lib/ticket-edit";
import { commissionFor } from "@/lib/passes";

const request = (body, uid) => new Request("http://localhost/api/admin", { method: "POST", headers: { "Content-Type": "application/json", ...(uid ? { authorization: `Bearer ${uid}` } : {}) }, body: JSON.stringify(body) });
const seed = (collection, id, value) => state.db.collection(collection).doc(id).set(value);
const read = async (collection, id) => (await state.db.collection(collection).doc(id).get()).data();
const auditLog = async () => (await state.db.collection("audit_log").get()).docs.map(d => d.data());
const ticket = (extra = {}) => ({ userId: "owner", userName: "TEST DANCER", status: "active", passType: "Full Pass", price: 150, ticketID: "ABC123", festivalYear: 2027, ...extra });

beforeEach(async () => {
  vi.clearAllMocks();
  state.db = new MemoryFirestore();
  state.verify.mockImplementation(async token => ({ uid: token, email: `${token}@example.com`, email_verified: true, firebase: { sign_in_provider: "password" } }));
  for (const [uid, role] of [["owner", "user"], ["amb", "promoter"], ["admin", "admin"], ["root", "superadmin"], ["root2", "superadmin"]]) {
    await seed("users", uid, { role, displayName: "Name " + uid, email: `${uid}@example.com` });
  }
  await seed("tickets", "paid", ticket());
  await seed("tickets", "pending", ticket({ status: "pending", ticketID: "PEN001" }));
  await seed("ticket_codes", "ABC123", { ticketId: "paid" });
});

describe("POST /api/admin/changes", () => {
  it("requires a signed-in admin or superadmin", async () => {
    const body = { changes: [{ collection: "tickets", id: "paid", status: "used" }] };
    expect((await changes(request(body))).status).toBe(401);
    for (const uid of ["owner", "amb"]) expect((await changes(request(body, uid))).status).toBe(403);
    expect((await read("tickets", "paid")).status).toBe("active");
    expect(await auditLog()).toEqual([]);
  });

  it("lets an admin switch a paid pass between active and used, and logs who did it", async () => {
    const response = await changes(request({ changes: [{ collection: "tickets", id: "paid", status: "used" }] }, "admin"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, applied: 1 });
    expect((await read("tickets", "paid")).status).toBe("used");
    const [entry, ...rest] = await auditLog();
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({
      action: "ticket.update",
      actor: { uid: "admin", role: "admin", email: "admin@example.com" },
      target: { collection: "tickets", id: "paid" },
      before: { status: "active" },
      after: { status: "used" },
    });
    expect(entry.at).toBeInstanceOf(Date);
  });

  it("keeps admins to ticket status: no roles, pass types or deletions", async () => {
    for (const change of [
      { collection: "users", id: "owner", role: "superadmin" },
      { collection: "tickets", id: "paid", passType: "Performers Pass" },
      { collection: "tickets", id: "paid", deleted: true },
    ]) {
      expect((await changes(request({ changes: [change] }, "admin"))).status).toBe(403);
    }
    expect((await read("users", "owner")).role).toBe("user");
    expect(await read("tickets", "paid")).toEqual(ticket());
    expect(await auditLog()).toEqual([]);
  });

  it("never marks an unpaid pass as paid, and applies nothing when one change is refused", async () => {
    const response = await changes(request({ changes: [
      { collection: "tickets", id: "paid", status: "used" },
      { collection: "tickets", id: "pending", status: "active" },
    ] }, "root"));
    expect(response.status).toBe(409);
    expect((await read("tickets", "paid")).status).toBe("active");
    expect((await read("tickets", "pending")).status).toBe("pending");
    expect(await auditLog()).toEqual([]);
    for (const status of ["pending", "refunded"]) {
      expect((await changes(request({ changes: [{ collection: "tickets", id: "paid", status }] }, "root"))).status).toBe(400);
    }
  });

  it("lets a superadmin change roles, but not their own, and logs before and after", async () => {
    expect((await changes(request({ changes: [{ collection: "users", id: "owner", role: "promoter" }] }, "root"))).status).toBe(200);
    expect((await read("users", "owner")).role).toBe("promoter");
    expect(await auditLog()).toMatchObject([{ action: "user.role", actor: { uid: "root" }, target: { collection: "users", id: "owner" }, before: { role: "user" }, after: { role: "promoter" } }]);
    expect((await changes(request({ changes: [{ collection: "users", id: "root", role: "user" }] }, "root"))).status).toBe(403);
    expect((await read("users", "root")).role).toBe("superadmin");
    expect((await changes(request({ changes: [{ collection: "users", id: "owner", role: "owner" }] }, "root"))).status).toBe(400);
    expect((await changes(request({ changes: [{ collection: "users", id: "nobody", role: "user" }] }, "root"))).status).toBe(404);
  });

  it("lets a superadmin switch a promoter's accommodation access on and off, logged like a role change", async () => {
    const toggle = (accommodationAccess, user = "root") => changes(request({ changes: [{ collection: "users", id: "amb", accommodationAccess }] }, user));
    expect(await read("users", "amb")).not.toHaveProperty("accommodationAccess");
    expect((await toggle(true)).status).toBe(200);
    expect((await read("users", "amb")).accommodationAccess).toBe(true);
    expect((await toggle(false)).status).toBe(200);
    expect((await read("users", "amb")).accommodationAccess).toBe(false);
    expect(await auditLog()).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "user.accommodation", target: { collection: "users", id: "amb" }, before: { accommodationAccess: false }, after: { accommodationAccess: true } }),
      expect.objectContaining({ action: "user.accommodation", before: { accommodationAccess: true }, after: { accommodationAccess: false } }),
    ]));
    // Role and access can be saved together; unchanged values write nothing.
    const both = await changes(request({ changes: [{ collection: "users", id: "owner", role: "promoter", accommodationAccess: true }] }, "root"));
    expect(await both.json()).toEqual({ success: true, applied: 1 });
    expect(await read("users", "owner")).toMatchObject({ role: "promoter", accommodationAccess: true });
    expect(await (await toggle(false)).json()).toEqual({ success: true, applied: 0 });
    // Only superadmins, only booleans, never on tickets, never an empty user change.
    expect((await toggle(true, "admin")).status).toBe(403);
    for (const value of ["yes", 1, null]) expect((await toggle(value)).status).toBe(400);
    expect((await changes(request({ changes: [{ collection: "users", id: "amb" }] }, "root"))).status).toBe(400);
    expect((await changes(request({ changes: [{ collection: "tickets", id: "paid", status: "used", accommodationAccess: true }] }, "root"))).status).toBe(400);
    expect((await read("users", "amb")).accommodationAccess).toBe(false);
  });

  it("prices a pass-type change on the server and ignores prices sent by the browser", async () => {
    await seed("tickets", "guest", ticket({ promoterId: "amb", ticketID: "AMB001", commission: commissionFor("Full Pass") }));
    const response = await changes(request({ changes: [
      { collection: "tickets", id: "guest", passType: "Performers Pass", price: 0, commission: 999 },
      { collection: "tickets", id: "paid", passType: "Performers Pass", price: 0 },
    ] }, "root"));
    expect(response.status).toBe(200);
    expect(await read("tickets", "guest")).toMatchObject({ passType: "Performers Pass", price: passPriceAt("Performers Pass", new Date()), commission: commissionFor("Performers Pass") });
    // A paid website purchase keeps the price the buyer paid.
    expect(await read("tickets", "paid")).toMatchObject({ passType: "Performers Pass", price: 150 });
    const log = await auditLog();
    expect(log.find(e => e.target.id === "paid")).toMatchObject({ before: { passType: "Full Pass" }, after: { passType: "Performers Pass" } });
    expect(log.find(e => e.target.id === "guest").before).toMatchObject({ passType: "Full Pass", price: 150 });
  });

  it("deletes a ticket with its code, but not one that still holds a bed", async () => {
    await seed("tickets", "roomed", ticket({ ticketID: "ROOM01", roomId: "room-a" }));
    expect((await changes(request({ changes: [{ collection: "tickets", id: "roomed", deleted: true }] }, "root"))).status).toBe(409);
    expect(await read("tickets", "roomed")).toBeDefined();
    expect((await changes(request({ changes: [{ collection: "tickets", id: "paid", deleted: true }] }, "root"))).status).toBe(200);
    expect(await read("tickets", "paid")).toBeUndefined();
    expect(await read("ticket_codes", "ABC123")).toBeUndefined();
    expect(await auditLog()).toMatchObject([{ action: "ticket.delete", target: { id: "paid" }, before: { ticketID: "ABC123", userId: "owner", status: "active" } }]);
  });

  it("rejects malformed batches", async () => {
    const one = { collection: "tickets", id: "paid", status: "used" };
    for (const body of [
      {}, { changes: [] }, { changes: "x" }, { changes: [one, one] },
      { changes: Array.from({ length: 151 }, (_, i) => ({ ...one, id: `t${i}` })) },
      { changes: [{ collection: "settings", id: "system", status: "used" }] },
      { changes: [{ collection: "tickets", id: "a/b", status: "used" }] },
      { changes: [{ collection: "tickets", id: "paid" }] },
      { changes: [{ collection: "tickets", id: "paid", deleted: true, status: "used" }] },
      { changes: [{ collection: "users", id: "owner", role: "user", status: "used" }] },
    ]) {
      expect((await changes(request(body, "root"))).status).toBe(400);
    }
    expect(await auditLog()).toEqual([]);
  });

  it("skips changes that change nothing", async () => {
    const response = await changes(request({ changes: [{ collection: "tickets", id: "paid", status: "active" }, { collection: "users", id: "owner", role: "user" }] }, "root"));
    expect(await response.json()).toEqual({ success: true, applied: 0 });
    expect(await auditLog()).toEqual([]);
  });
});

describe("POST /api/admin/applications", () => {
  const application = { userId: "owner", name: "Test Dancer", email: "owner@example.com", pitch: "I dance", mainStyle: "Salsa", status: "pending", createdAt: "2027-01-01T00:00:00.000Z" };
  beforeEach(async () => { await seed("promoter_requests", "owner", application); });

  it("is for superadmins only", async () => {
    const body = { requestId: "owner", decision: "approve" };
    expect((await applications(request(body))).status).toBe(401);
    for (const uid of ["owner", "amb", "admin"]) expect((await applications(request(body, uid))).status).toBe(403);
    expect((await read("users", "owner")).role).toBe("user");
    expect((await read("promoter_requests", "owner")).status).toBe("pending");
  });

  it("approves: the role, the application and the audit entry change together", async () => {
    const response = await applications(request({ requestId: "owner", decision: "approve" }, "root"));
    expect(await response.json()).toEqual({ success: true, status: "approved", role: "promoter" });
    expect(await read("users", "owner")).toMatchObject({ role: "promoter", applicationStatus: "approved", promoterDisplayName: "Test Dancer" });
    expect(await read("promoter_requests", "owner")).toMatchObject({ status: "approved", decidedBy: "root" });
    expect(await auditLog()).toMatchObject([{
      action: "application.approve", actor: { uid: "root", role: "superadmin" },
      target: { collection: "promoter_requests", id: "owner" },
      before: { status: "pending", role: "user", applicationStatus: null },
      after: { status: "approved", role: "promoter", applicationStatus: "approved" },
    }]);
  });

  it("never lowers a staff member's role on approval", async () => {
    await seed("promoter_requests", "admin", { ...application, userId: "admin" });
    expect((await applications(request({ requestId: "admin", decision: "approve" }, "root"))).status).toBe(200);
    expect(await read("users", "admin")).toMatchObject({ role: "admin", applicationStatus: "approved" });
  });

  it("rejects: the role stays, the decision is logged", async () => {
    expect((await applications(request({ requestId: "owner", decision: "reject" }, "root"))).status).toBe(200);
    expect(await read("users", "owner")).toMatchObject({ role: "user", applicationStatus: "rejected" });
    expect((await read("promoter_requests", "owner")).status).toBe("declined");
    expect(await auditLog()).toMatchObject([{ action: "application.reject", after: { status: "declined", applicationStatus: "rejected" } }]);
  });

  it("refuses unknown decisions, missing applications and applications filed for someone else", async () => {
    expect((await applications(request({ requestId: "owner", decision: "promote" }, "root"))).status).toBe(400);
    expect((await applications(request({ requestId: "nobody", decision: "approve" }, "root"))).status).toBe(404);
    await seed("promoter_requests", "amb", { ...application, userId: "owner" });
    expect((await applications(request({ requestId: "amb", decision: "approve" }, "root"))).status).toBe(400);
    expect(await auditLog()).toEqual([]);
  });
});
