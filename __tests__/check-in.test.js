// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFirestore } from "./helpers/memory-firestore";

const mocked = vi.hoisted(() => ({ db: null, verify: vi.fn() }));
vi.mock("@/lib/firebase-admin", () => ({ get adminDb() { return mocked.db; }, adminAuth: { verifyIdToken: mocked.verify } }));
import { POST as checkIn } from "@/app/api/tickets/check-in/route";
import { getActiveFestivalYear } from "@/lib/utils";

const req = (body, uid = "scanner") => new Request("http://localhost/api/tickets/check-in", { method: "POST", headers: { authorization: "Bearer " + uid, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const read = async id => (await mocked.db.collection("tickets").doc(id).get()).data();
const seed = (collection, id, data) => mocked.db.collection(collection).doc(id).set(data);

describe("POST /api/tickets/check-in", () => {
  beforeEach(async () => {
    mocked.db = new MemoryFirestore();
    mocked.verify.mockImplementation(async token => ({ uid: token, email: token + "@example.com" }));
    for (const [uid, role] of [["scanner", "scanner"], ["admin", "admin"], ["amb", "ambassador"]]) await seed("users", uid, { role });
    const year = getActiveFestivalYear();
    await seed("tickets", "active", { status: "active", festivalYear: year, userName: "ANNA" });
    await seed("tickets", "pending", { status: "pending", festivalYear: year });
    await seed("tickets", "old", { status: "active", festivalYear: year - 1 });
  });
  afterEach(() => vi.restoreAllMocks());

  it("marks an active ticket as used and records who checked it in", async () => {
    const response = await checkIn(req({ ticketId: "active" }));
    expect(response.status).toBe(200);
    const ticket = await read("active");
    expect(ticket.status).toBe("used");
    expect(ticket.checkedInBy).toBe("scanner");
    expect(typeof ticket.checkInTime).toBe("string");
  });

  it("lets only one of two simultaneous scans pass", async () => {
    const results = await Promise.all([checkIn(req({ ticketId: "active" })), checkIn(req({ ticketId: "active" }, "admin"))]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  });

  it("refuses used, unpaid, old and missing tickets", async () => {
    await checkIn(req({ ticketId: "active" }));
    expect(await (await checkIn(req({ ticketId: "active" }))).json()).toEqual({ error: "ticketUsed" });
    expect(await (await checkIn(req({ ticketId: "pending" }))).json()).toEqual({ error: "ticketInactive" });
    expect(await (await checkIn(req({ ticketId: "old" }))).json()).toEqual({ error: "ticketWrongYear" });
    expect((await checkIn(req({ ticketId: "nope" }))).status).toBe(404);
    expect((await read("pending")).status).toBe("pending");
  });

  it("requires a staff role", async () => {
    expect((await checkIn(req({ ticketId: "active" }, "amb"))).status).toBe(403);
    expect((await read("active")).status).toBe("active");
  });
});
