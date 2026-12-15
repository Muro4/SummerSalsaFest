// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFirestore } from "./helpers/memory-firestore";

const mocked = vi.hoisted(() => ({ db: null, verify: vi.fn() }));
vi.mock("@/lib/firebase-admin", () => ({ get adminDb() { return mocked.db; }, adminAuth: { verifyIdToken: mocked.verify } }));
import { POST as edit } from "@/app/api/tickets/edit/route";
import { canEditTicket, passTypeChange, ticketEditsOpen } from "@/lib/ticket-edit";

const req = (body, user = "amb-a") => new Request("http://localhost/api/tickets/edit", { method: "POST", headers: { authorization: "Bearer " + user, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const read = async (collection, id) => (await mocked.db.collection(collection).doc(id).get()).data();
const seed = (collection, id, data) => mocked.db.collection(collection).doc(id).set(data);
const at = iso => vi.setSystemTime(new Date(iso));
const pass = {
  userId: "amb-a", promoterId: "amb-a", userName: "ANNA IVANOVA", ticketID: "ABC123", status: "active", festivalYear: 2027,
  passType: "Full Pass", price: 110, commission: 10, accommodation: "Detelina", roomId: "room-d", days: 3, accommodationPrice: 210,
  purchaseDate: "2027-02-01T10:00:00.000Z",
};
const guest = { id: "ticket-a", ticketId: "ticket-a", ticketID: "ABC123", name: "ANNA IVANOVA", passType: "Full Pass", days: 3 };
const room = (hotelId, roomNumber, extra = {}) => ({ hotelId, roomNumber, capacity: 2, pricePerPersonPerNight: 50, occupants: [], locks: [], ...extra });

describe("edit deadline (festival-local)", () => {
  it("is open until the end of 18 July in Sofia", () => {
    expect(ticketEditsOpen(2027, new Date("2027-07-18T23:59:59+03:00"))).toBe(true);
    expect(ticketEditsOpen(2027, new Date("2027-07-19T00:00:00+03:00"))).toBe(false);
    expect(ticketEditsOpen(undefined, new Date("2027-01-01"))).toBe(false);
  });
  it("applies only to active passes registered by a promoter", () => {
    const now = new Date("2027-05-01T12:00:00Z");
    expect(canEditTicket(pass, now)).toBe(true);
    expect(canEditTicket({ ...pass, status: "used" }, now)).toBe(false);
    expect(canEditTicket({ ...pass, promoterId: null }, now)).toBe(false);
  });
});

describe("admin pass-type change", () => {
  const july = new Date("2027-07-10T10:00:00+03:00");
  it("reprices promoter passes at today's price with the new commission, whatever the status", () => {
    expect(passTypeChange(pass, "Performers Pass", "active", july)).toEqual({ passType: "Performers Pass", price: 90, commission: 5 });
    expect(passTypeChange({ ...pass, status: "used" }, "Full Pass", "used", july)).toEqual({ passType: "Full Pass", price: 140, commission: 10 });
    expect(passTypeChange(pass, "Free Full Pass", "active", july)).toEqual({ passType: "Free Full Pass", price: 0, commission: 0 });
  });
  it("keeps the old behaviour for website purchases: only pending tickets are repriced, with the markup", () => {
    const web = { ...pass, promoterId: null, commission: 0 };
    expect(passTypeChange(web, "Full Pass", "pending", july)).toEqual({ passType: "Full Pass", price: 145 });
    expect(passTypeChange(web, "Performers Pass", "active", july)).toEqual({ passType: "Performers Pass" });
  });
});

describe("POST /api/tickets/edit", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2027-07-10T10:00:00+03:00");
    mocked.db = new MemoryFirestore();
    mocked.verify.mockImplementation(async token => ({ uid: token, email: token + "@example.com" }));
    for (const [uid, role] of [["amb-a", "promoter"], ["amb-b", "promoter"], ["admin", "superadmin"]]) await seed("users", uid, { role, displayName: uid, ...(role === "promoter" && { accommodationAccess: true }) });
    await seed("tickets", "ticket-a", pass);
    await seed("rooms", "room-d", room("Detelina", "101", { promoterRate: 70, occupants: [guest] }));
    await seed("rooms", "room-k", room("Kabakum", "7", { promoterRate: 55 }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("changes the pass type at today's price and commission, and updates the hotel list", async () => {
    const response = await edit(req({ ticketId: "ticket-a", action: "passType", passType: "Performers Pass" }));
    expect(response.status).toBe(200);
    expect((await response.json()).ticket).toEqual({ passType: "Performers Pass", price: 90, commission: 5 });
    expect(await read("tickets", "ticket-a")).toMatchObject({ passType: "Performers Pass", price: 90, commission: 5, accommodationPrice: 210 });
    expect((await read("rooms", "room-d")).occupants[0].passType).toBe("Performers Pass");
    // Back to a Full Pass in July costs the late price, not the early one it was sold at.
    await edit(req({ ticketId: "ticket-a", action: "passType", passType: "Full Pass" }));
    expect(await read("tickets", "ticket-a")).toMatchObject({ price: 140, commission: 10 });
    await edit(req({ ticketId: "ticket-a", action: "passType", passType: "Free Full Pass" }));
    expect(await read("tickets", "ticket-a")).toMatchObject({ price: 0, commission: 0 });
  });

  it("moves the guest to another hotel at that room's current promoter price", async () => {
    const response = await edit(req({ ticketId: "ticket-a", action: "room", roomId: "room-k" }));
    expect(response.status).toBe(200);
    expect(await read("tickets", "ticket-a")).toMatchObject({ roomId: "room-k", accommodation: "Kabakum", days: 3, accommodationPrice: 165 });
    expect((await read("rooms", "room-d")).occupants).toEqual([]);
    expect((await read("rooms", "room-k")).occupants).toEqual([expect.objectContaining({ ticketId: "ticket-a", name: "ANNA IVANOVA" })]);
  });

  it("adds a stay to a pass without one and removes it again", async () => {
    await seed("tickets", "ticket-a", { ...pass, accommodation: "None", roomId: null, days: 0, accommodationPrice: 0 });
    await seed("rooms", "room-d", room("Detelina", "101", { promoterRate: 70 }));
    expect((await edit(req({ ticketId: "ticket-a", action: "room", roomId: "room-d" }))).status).toBe(200);
    expect(await read("tickets", "ticket-a")).toMatchObject({ roomId: "room-d", accommodation: "Detelina", days: 3, accommodationPrice: 210 });
    expect((await edit(req({ ticketId: "ticket-a", action: "room", roomId: null }))).status).toBe(200);
    expect(await read("tickets", "ticket-a")).toMatchObject({ roomId: null, accommodation: "None", days: 0, accommodationPrice: 0 });
    expect((await read("rooms", "room-d")).occupants).toEqual([]);
  });

  it("refuses full and blocked rooms, counting live holds", async () => {
    await seed("rooms", "room-k", room("Kabakum", "7", { capacity: 1, locks: [{ ownerId: "amb-b", draftId: "d1", name: "X", expiresAt: Date.now() + 60000 }] }));
    expect((await edit(req({ ticketId: "ticket-a", action: "room", roomId: "room-k" }))).status).toBe(409);
    await seed("rooms", "room-k", room("Kabakum", "7", { isBlocked: true }));
    const blocked = await edit(req({ ticketId: "ticket-a", action: "room", roomId: "room-k" }));
    expect(await blocked.json()).toEqual({ error: "roomBlocked" });
    expect((await read("tickets", "ticket-a")).roomId).toBe("room-d");
  });

  it("moves a pass into a locked room only when the room is reserved for its promoter", async () => {
    await seed("rooms", "room-k", room("Kabakum", "7", { isBlocked: true, allowedPromoterIds: ["amb-b"] }));
    expect((await edit(req({ ticketId: "ticket-a", action: "room", roomId: "room-k" }))).status).toBe(409);
    await seed("rooms", "room-k", room("Kabakum", "7", { isBlocked: true, allowedPromoterIds: ["amb-a"] }));
    expect((await edit(req({ ticketId: "ticket-a", action: "room", roomId: "room-k" }))).status).toBe(200);
    expect(await read("tickets", "ticket-a")).toMatchObject({ roomId: "room-k", accommodation: "Kabakum" });
  });

  it("closes at the end of 18 July and honours the dev time machine only in development", async () => {
    at("2027-07-19T00:00:00+03:00");
    const closed = await edit(req({ ticketId: "ticket-a", action: "passType", passType: "Performers Pass" }));
    expect(closed.status).toBe(403);
    expect(await closed.json()).toEqual({ error: "ticketEditClosed" });
    const travelled = { ticketId: "ticket-a", action: "passType", passType: "Performers Pass", devNow: "2027-07-01T09:00:00.000Z" };
    expect((await edit(req(travelled))).status).toBe(403);
    vi.stubEnv("NODE_ENV", "development");
    expect((await edit(req(travelled))).status).toBe(200);
  });

  it("only lets the promoter who registered an active pass change it", async () => {
    expect((await edit(req({ ticketId: "ticket-a", action: "passType", passType: "Performers Pass" }, "amb-b"))).status).toBe(403);
    await seed("tickets", "web", { ...pass, promoterId: null });
    expect((await edit(req({ ticketId: "web", action: "passType", passType: "Performers Pass" }))).status).toBe(403);
    await seed("tickets", "used", { ...pass, status: "used" });
    expect(await (await edit(req({ ticketId: "used", action: "passType", passType: "Performers Pass" }))).json()).toEqual({ error: "ticketEditInactive" });
    for (const body of [{ ticketId: "ticket-a", action: "passType", passType: "VIP" }, { ticketId: "ticket-a", action: "price" }, { ticketId: "ticket-a", action: "room", roomId: "a/b" }]) {
      expect((await edit(req(body))).status).toBe(400);
    }
  });
  it("freezes the stays of a promoter without accommodation access, but still lets them change the pass", async () => {
    await seed("users", "amb-a", { role: "promoter", displayName: "amb-a" });
    for (const roomId of ["room-k", null]) {
      const response = await edit(req({ ticketId: "ticket-a", action: "room", roomId }));
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "noAccommodationAccess" });
    }
    expect(await read("tickets", "ticket-a")).toMatchObject({ roomId: "room-d", accommodation: "Detelina", accommodationPrice: 210 });
    expect((await read("rooms", "room-d")).occupants).toHaveLength(1);
    expect((await edit(req({ ticketId: "ticket-a", action: "passType", passType: "Performers Pass" }))).status).toBe(200);
  });
});
