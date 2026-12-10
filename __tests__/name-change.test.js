// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFirestore } from "./helpers/memory-firestore";

const mocked = vi.hoisted(() => ({ db: null, verify: vi.fn() }));
vi.mock("@/lib/firebase-admin", () => ({ get adminDb() { return mocked.db; }, adminAuth: { verifyIdToken: mocked.verify } }));
import { POST as rename } from "@/app/api/tickets/name/route";
import { NAME_CHANGE_FEE, NAME_CHANGE_LIMIT, nameChangePolicy } from "@/lib/name-change";

const req = (body, owner = "amb-a") => new Request("http://localhost/api/tickets/name", { method: "POST", headers: { authorization: "Bearer " + owner, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const read = async (collection, id) => (await mocked.db.collection(collection).doc(id).get()).data();
const seed = (collection, id, data) => mocked.db.collection(collection).doc(id).set(data);
const at = iso => vi.setSystemTime(new Date(iso));
const pass = { userId: "amb-a", userName: "ANNA IVANOVA", status: "active", festivalYear: 2027, passType: "Full Pass", price: 140, commission: 10, roomId: null };

describe("name-change policy (festival-local dates)", () => {
  it("is free until the end of 7 July in Sofia", () => {
    expect(nameChangePolicy(2027, new Date("2027-01-15T12:00:00Z"))).toEqual({ status: "free", allowed: true, fee: 0 });
    expect(nameChangePolicy(2027, new Date("2027-07-07T23:59:59+03:00")).fee).toBe(0);
  });
  it("charges the fee from 8 July through 26 July", () => {
    expect(nameChangePolicy(2027, new Date("2027-07-08T00:00:00+03:00"))).toEqual({ status: "fee", allowed: true, fee: NAME_CHANGE_FEE });
    expect(nameChangePolicy(2027, new Date("2027-07-26T23:59:59+03:00")).fee).toBe(25);
  });
  it("is closed from 27 July and for unknown years", () => {
    expect(nameChangePolicy(2027, new Date("2027-07-27T00:00:00+03:00")).allowed).toBe(false);
    expect(nameChangePolicy(2026, new Date("2026-12-05T12:00:00Z")).allowed).toBe(false);
    expect(nameChangePolicy(undefined, new Date("2027-01-01")).allowed).toBe(false);
    expect(nameChangePolicy("2027", new Date("2027-02-01")).allowed).toBe(true);
  });
});

describe("POST /api/tickets/name", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2027-03-01T12:00:00Z");
    mocked.db = new MemoryFirestore();
    mocked.verify.mockImplementation(async token => ({ uid: token, email: token + "@example.com" }));
    for (const [uid, role] of [["amb-a", "ambassador"], ["amb-b", "ambassador"], ["admin", "superadmin"], ["attendee", "user"]]) await seed("users", uid, { role, displayName: uid });
    await seed("tickets", "ticket-a", pass);
  });
  afterEach(() => { vi.useRealTimers(); });

  it("renames for free until 7 July and records the change", async () => {
    const response = await rename(req({ ticketId: "ticket-a", name: " maria petrova ", expectedFee: 0 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, userName: "MARIA PETROVA", nameChangeFees: 0, fee: 0 });
    const ticket = await read("tickets", "ticket-a");
    expect(ticket).toMatchObject({ userName: "MARIA PETROVA", nameChangeFees: 0, price: 140, commission: 10 });
    expect(ticket.nameChanges).toEqual([{ from: "ANNA IVANOVA", to: "MARIA PETROVA", fee: 0, changedAt: "2027-03-01T12:00:00.000Z", changedBy: "amb-a" }]);
  });

  it("charges €25 per change between 8 and 26 July and accumulates it on the ticket", async () => {
    at("2027-07-10T10:00:00+03:00");
    expect((await rename(req({ ticketId: "ticket-a", name: "MARIA PETROVA", expectedFee: 25 }))).status).toBe(200);
    expect((await rename(req({ ticketId: "ticket-a", name: "ELENA GEORGIEVA", expectedFee: 25 }))).status).toBe(200);
    const ticket = await read("tickets", "ticket-a");
    expect(ticket.nameChangeFees).toBe(50);
    expect(ticket.nameChanges.map(change => change.fee)).toEqual([25, 25]);
  });

  it("refuses a fee the ambassador did not confirm", async () => {
    at("2027-07-08T00:00:01+03:00");
    const response = await rename(req({ ticketId: "ticket-a", name: "MARIA PETROVA", expectedFee: 0 }));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("nameChangeFeeChanged");
    expect((await read("tickets", "ticket-a")).userName).toBe("ANNA IVANOVA");
  });

  it("refuses changes from 27 July", async () => {
    at("2027-07-27T00:00:00+03:00");
    const response = await rename(req({ ticketId: "ticket-a", name: "MARIA PETROVA", expectedFee: 0 }));
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("nameChangeClosed");
  });

  it("updates the guest name in the hotel allocation", async () => {
    await seed("rooms", "room-a", { hotelId: "Detelina", capacity: 2, occupants: [{ id: "ticket-a", ticketId: "ticket-a", name: "ANNA IVANOVA", days: 3 }, { id: "other", ticketId: "other", name: "BORIS" }], locks: [] });
    await seed("tickets", "ticket-a", { ...pass, roomId: "room-a" });
    expect((await rename(req({ ticketId: "ticket-a", name: "Maria Petrova", expectedFee: 0 }))).status).toBe(200);
    expect((await read("rooms", "room-a")).occupants.map(occupant => occupant.name)).toEqual(["MARIA PETROVA", "BORIS"]);
  });

  it("enforces ownership, roles, status and input", async () => {
    const attempt = async (body, user) => (await rename(req({ ticketId: "ticket-a", name: "MARIA PETROVA", expectedFee: 0, ...body }, user))).status;
    expect(await attempt({}, "amb-b")).toBe(403);
    expect(await attempt({}, "attendee")).toBe(403);
    expect(await attempt({ ticketId: "missing" })).toBe(404);
    expect(await attempt({ name: "A" })).toBe(400);
    expect(await attempt({ name: "MARIA 123" })).toBe(400);
    expect(await attempt({ name: "anna ivanova" })).toBe(400);
    expect(await attempt({ expectedFee: "0" })).toBe(400);
    await seed("tickets", "ticket-a", { ...pass, status: "used" });
    expect(await attempt({})).toBe(409);
    expect((await read("tickets", "ticket-a")).userName).toBe("ANNA IVANOVA");
  });

  it("lets a superadmin rename any ticket from the admin panel and caps the change history", async () => {
    at("2027-07-10T10:00:00+03:00");
    expect((await rename(req({ ticketId: "ticket-a", name: "MARIA PETROVA", expectedFee: 0, asAdmin: true }, "admin"))).status).toBe(200);
    expect((await read("tickets", "ticket-a")).nameChangeFees).toBe(0);
    // Without the admin panel flag a superadmin may only rename their own passes.
    expect((await rename(req({ ticketId: "ticket-a", name: "ELENA GEORGIEVA", expectedFee: 25 }, "admin"))).status).toBe(403);
    expect((await rename(req({ ticketId: "ticket-a", name: "ELENA GEORGIEVA", expectedFee: 0, asAdmin: true }, "amb-a"))).status).toBe(409);
    at("2027-03-01T12:00:00Z");
    await seed("tickets", "ticket-a", { ...pass, nameChanges: Array.from({ length: NAME_CHANGE_LIMIT }, () => ({})) });
    expect((await rename(req({ ticketId: "ticket-a", name: "MARIA PETROVA", expectedFee: 0 }))).status).toBe(409);
  });

  it("charges a superadmin the fee on their own guest dancer passes, as the dashboard shows", async () => {
    await seed("tickets", "ticket-own", { ...pass, userId: "admin" });
    at("2027-07-10T10:00:00+03:00");
    const response = await rename(req({ ticketId: "ticket-own", name: "MARIA PETROVA", expectedFee: 25 }, "admin"));
    expect(response.status).toBe(200);
    expect((await read("tickets", "ticket-own")).nameChangeFees).toBe(25);
  });

  it("uses the dev time machine date only in development", async () => {
    const body = { ticketId: "ticket-a", name: "MARIA PETROVA", expectedFee: 25, devNow: "2027-07-10T00:00:00.000Z" };
    vi.stubEnv("NODE_ENV", "production");
    expect((await rename(req(body))).status).toBe(409);
    vi.stubEnv("NODE_ENV", "development");
    expect((await rename(req(body))).status).toBe(200);
    vi.unstubAllEnvs();
    expect((await read("tickets", "ticket-a")).nameChangeFees).toBe(25);
  });
});
