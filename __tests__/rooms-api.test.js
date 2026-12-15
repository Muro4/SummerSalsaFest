// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFirestore } from "./helpers/memory-firestore";

const mocked = vi.hoisted(() => ({ db: null, verify: vi.fn() }));
vi.mock("@/lib/firebase-admin", () => ({ get adminDb() { return mocked.db; }, adminAuth: { verifyIdToken: mocked.verify }, adminAppCheck: null }));
import { POST as lock } from "@/app/api/rooms/lock/route";
import { POST as createTickets } from "@/app/api/tickets/create/route";
import { POST as updateEmail } from "@/app/api/tickets/email/route";
import { GET as sweep } from "@/app/api/rooms/sweep/route";
import { POST as manage } from "@/app/api/rooms/manage/route";
import { draftKey } from "@/lib/room-server";
import { roomState } from "@/lib/rooms";

const req = (body, owner = "amb-a") => new Request("http://localhost/api/test", { method: "POST", headers: { authorization: "Bearer " + owner, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const reserve = (owner = "amb-a", draftId = "draft-a", roomId = "room-a") => lock(req({ action: "lock", roomId, draftId, name: "Test Dancer", gender: "female" }, owner));
const ticket = (draftId = "draft-a", roomId = "room-a") => ({ draftId, roomId, userName: "Test Dancer", passType: "Full Pass", accommodation: roomId ? "Detelina" : "None", attendeeEmail: "dancer@example.com" });
const finalize = (tickets = [ticket()], owner = "amb-a") => createTickets(req({ tickets, isPromoterRegistration: true }, owner));
const read = async (collection, id) => (await mocked.db.collection(collection).doc(id).get()).data();
const seed = (collection, id, data) => mocked.db.collection(collection).doc(id).set(data);
const sweepReq = () => new Request("http://localhost/api/rooms/sweep", { headers: { authorization: "Bearer admin" } });

beforeEach(async () => {
  mocked.db = new MemoryFirestore();
  mocked.verify.mockImplementation(async token => {
    if (token === "invalid") throw new Error("Invalid token");
    return { uid: token, email: token + "@example.com" };
  });
  await Promise.all(["amb-a", "amb-b", "admin", "attendee"].map(uid => seed("users", uid, { role: uid === "admin" ? "superadmin" : uid === "attendee" ? "user" : "promoter", displayName: uid, ...(uid.startsWith("amb") && { accommodationAccess: true }) })));
  // A promoter an admin has not enabled accommodation for (the default).
  await seed("users", "amb-bg", { role: "promoter", displayName: "amb-bg" });
  await seed("rooms", "room-a", { hotelId: "Detelina", roomNumber: "101", capacity: 1, pricePerPersonPerNight: 60, occupants: [], locks: [], isBlocked: false });
});

describe("ticket recipient editing", () => {
  it("updates only the owner's email and synchronizes a legacy alias", async () => {
    await seed("tickets", "ticket-a", { userId: "amb-a", guestEmail: "old@example.com", email: "old@example.com", status: "active", roomId: "room-a" });
    const response = await updateEmail(req({ ticketId: "ticket-a", email: " NEW@example.com " }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, email: "new@example.com" });
    expect(await read("tickets", "ticket-a")).toEqual({ userId: "amb-a", guestEmail: "new@example.com", email: "new@example.com", status: "active", roomId: "room-a" });
  });
  it("rejects other promoters, attendees, missing tickets and malformed emails", async () => {
    await seed("tickets", "ticket-a", { userId: "amb-a", guestEmail: "old@example.com" });
    expect((await updateEmail(req({ ticketId: "ticket-a", email: "new@example.com" }, "amb-b"))).status).toBe(403);
    expect((await updateEmail(req({ ticketId: "ticket-a", email: "new@example.com" }, "attendee"))).status).toBe(403);
    expect((await updateEmail(req({ ticketId: "missing", email: "new@example.com" }))).status).toBe(404);
    for (const email of [null, 123, "invalid", "a".repeat(255) + "@example.com"]) {
      expect((await updateEmail(req({ ticketId: "ticket-a", email }))).status).toBe(400);
    }
    expect((await read("tickets", "ticket-a")).guestEmail).toBe("old@example.com");
  });
  it("allows an administrator to clear a recipient", async () => {
    await seed("tickets", "ticket-a", { userId: "amb-a", guestEmail: "old@example.com" });
    expect((await updateEmail(req({ ticketId: "ticket-a", email: " " }, "admin"))).status).toBe(200);
    expect((await read("tickets", "ticket-a")).guestEmail).toBe("");
  });
});

describe("room authorization and concurrent allocation", () => {
  it("rejects malformed payloads without an internal error", async () => {
    expect((await lock(req(null))).status).toBe(400);
    expect((await createTickets(req(null))).status).toBe(400);
    expect((await manage(req(null, "admin"))).status).toBe(400);
    expect((await lock(req({ action: "lock", roomId: "../room", draftId: "a", name: "Name" }))).status).toBe(400);
  });
  it("updates hold names and genders without extending their expiry", async () => {
    await reserve();
    const before = (await read("rooms", "room-a")).locks[0];
    expect((await lock(req({ action: "details", roomId: "room-a", draftId: "draft-a", name: "Updated Name", gender: "other" }))).status).toBe(200);
    expect((await read("rooms", "room-a")).locks[0]).toMatchObject({ name: "Updated Name", gender: "other", expiresAt: before.expiresAt });
  });
  it("verifies tokens and roles and rejects arbitrary actions", async () => {
    expect((await reserve("invalid")).status).toBe(401);
    expect((await reserve("attendee")).status).toBe(403);
    expect((await lock(req({ action: "anything", roomId: "room-a", draftId: "a" }))).status).toBe(400);
    expect((await manage(req({ action: "delete", roomId: "room-a" }))).status).toBe(403);
    expect((await sweep(new Request("http://localhost/api/rooms/sweep"))).status).toBe(401);
  });
  it("allows only one of two simultaneous promoters to take the last bed", async () => {
    const responses = await Promise.all([reserve(), reserve("amb-b", "draft-b")]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
    expect((await read("rooms", "room-a")).locks).toHaveLength(1);
    expect(mocked.db.conflicts).toBeGreaterThan(0);
  });
  it("makes retries/renewals idempotent even when a room is full", async () => {
    await reserve();
    expect((await reserve()).status).toBe(200);
    expect((await read("rooms", "room-a")).locks).toHaveLength(1);
  });
  it("prevents one owner from releasing another owner's hold", async () => {
    await reserve();
    expect((await lock(req({ action: "unlock", draftId: "draft-a" }, "amb-b"))).status).toBe(200);
    expect((await read("rooms", "room-a")).locks).toHaveLength(1);
  });
  it("moves atomically and retains the original bed when a target is full", async () => {
    await seed("rooms", "room-b", { ...(await read("rooms", "room-a")), roomNumber: "102" });
    await reserve();
    await reserve("amb-b", "draft-b", "room-b");
    expect((await reserve("amb-a", "draft-a", "room-b")).status).toBe(409);
    expect((await read("rooms", "room-a")).locks).toHaveLength(1);
    await lock(req({ action: "unlock", draftId: "draft-b" }, "amb-b"));
    expect((await reserve("amb-a", "draft-a", "room-b")).status).toBe(200);
    expect((await read("rooms", "room-a")).locks).toHaveLength(0);
    expect((await read("rooms", "room-b")).locks).toHaveLength(1);
  });
  it("serializes simultaneous moves of the same draft", async () => {
    await seed("rooms", "room-b", { ...(await read("rooms", "room-a")), roomNumber: "102" });
    await Promise.all([reserve(), reserve("amb-a", "draft-a", "room-b")]);
    const states = await Promise.all(["room-a", "room-b"].map(id => read("rooms", id)));
    expect(states.reduce((sum, room) => sum + room.locks.length, 0)).toBe(1);
  });
  it("reclaims expired capacity without requiring the sweeper", async () => {
    await reserve();
    const room = await read("rooms", "room-a");
    await seed("rooms", "room-a", { ...room, locks: room.locks.map(l => ({ ...l, expiresAt: Date.now() - 1 })) });
    expect((await reserve("amb-b", "draft-b")).status).toBe(200);
    expect((await read("rooms", "room-a")).locks[0].ownerId).toBe("amb-b");
  });
});

describe("atomic ticket confirmation and cleanup", () => {
  it("returns committed history records and their festival year on first submission and retry", async () => {
    const payload = [{ ...ticket("history", null), attendeeEmail: "dancer@example.com" }];
    const first = await (await finalize(payload)).json();
    const retry = await (await finalize(payload)).json();
    expect(retry.tickets).toEqual(first.tickets);
    expect(first.tickets[0]).toMatchObject({ status: "active", guestEmail: "dancer@example.com", userId: "amb-a" });
    expect(first.tickets[0].festivalYear).toEqual(expect.any(Number));
    expect(await read("tickets", first.tickets[0].id)).toEqual(expect.objectContaining(first.tickets.map(({ id, ...data }) => data)[0]));
  });
  it("saves the attendee email without changing ownership or confirmation", async () => {
    await reserve();
    expect((await finalize([{ ...ticket(), attendeeEmail: "  ANNA@example.com " }])).status).toBe(200);
    const issued = (await mocked.db.collection("tickets").get()).docs[0].data();
    expect(issued).toMatchObject({ guestEmail: "anna@example.com", userId: "amb-a", isGuest: false, roomId: "room-a", status: "active" });
  });
  it("requires a valid attendee email before creating promoter tickets", async () => {
    expect((await finalize([{ ...ticket("bad-email", null), attendeeEmail: "not-an-email" }])).status).toBe(400);
    expect((await mocked.db.collection("tickets").get()).size).toBe(0);
    for (const attendeeEmail of [undefined, "", "   "]) {
      expect((await finalize([{ ...ticket("no-email", null), attendeeEmail }])).status).toBe(400);
    }
    expect((await mocked.db.collection("tickets").get()).size).toBe(0);
  });
  it("does not let a promoter clear a recipient email", async () => {
    await seed("tickets", "ticket-a", { userId: "amb-a", guestEmail: "old@example.com" });
    expect((await updateEmail(req({ ticketId: "ticket-a", email: " " }))).status).toBe(400);
    expect((await read("tickets", "ticket-a")).guestEmail).toBe("old@example.com");
  });
  it("converts a hold to a permanent occupant and is safe to retry concurrently", async () => {
    await reserve();
    const results = await Promise.all([finalize(), finalize()]);
    expect(results.map(r => r.status)).toEqual([200, 200]);
    const room = await read("rooms", "room-a");
    expect(room.locks).toHaveLength(0);
    expect(room.occupants).toHaveLength(1);
    const issued = await mocked.db.collection("tickets").get();
    expect(issued.size).toBe(1);
    expect(room.occupants[0].ticketId).toBe(issued.docs[0].id);
    expect(issued.docs[0].data()).toMatchObject({ roomId: "room-a", accommodation: "Detelina", status: "active", accommodationPrice: 180 });
    await lock(req({ action: "unlock", draftIds: ["draft-a"] }));
    expect((await read("rooms", "room-a")).occupants).toHaveLength(1);
  });
  it("rejects the entire group if even one hold is missing or expired", async () => {
    await reserve();
    expect((await finalize([ticket(), ticket("missing")])).status).toBe(409);
    expect((await mocked.db.collection("tickets").get()).size).toBe(0);
    expect((await read("rooms", "room-a")).locks).toHaveLength(1);
    await seed("room_drafts", draftKey("amb-a", "draft-a"), { ownerId: "amb-a", state: "held", roomId: "room-a", expiresAt: Date.now() - 1 });
    expect((await finalize()).status).toBe(409);
  });
  it("cannot confirm another owner's reservation", async () => {
    await reserve();
    expect((await finalize([ticket()], "amb-b")).status).toBe(409);
    expect((await mocked.db.collection("tickets").get()).size).toBe(0);
  });
  it("supports pass-only drafts and disallows attendee accommodation requests", async () => {
    expect((await finalize([ticket("pass-only", null)])).status).toBe(200);
    const tickets = await mocked.db.collection("tickets").get();
    expect(tickets.docs[0].data()).toMatchObject({ accommodation: "None", roomId: null });
    expect((await createTickets(req({ tickets: [ticket()] }, "attendee"))).status).toBe(403);
  });
  it("serializes cancellation against finalization without leaving orphaned occupancy", async () => {
    await reserve();
    const [created] = await Promise.all([finalize(), lock(req({ action: "unlock", draftId: "draft-a" }))]);
    const room = await read("rooms", "room-a");
    const tickets = await mocked.db.collection("tickets").get();
    expect(room.locks).toHaveLength(0);
    expect(room.occupants.length).toBe(tickets.size);
    expect([200, 409]).toContain(created.status);
  });
  it("sweeps only expired holds, including legacy locks, and preserves confirmed tickets", async () => {
    const past = Date.now() - 100;
    await seed("rooms", "room-a", { capacity: 4, occupants: [{ id: "confirmed", ticketId: "confirmed" }, { id: "legacy-draft" }, "legacy-confirmed"], locks: [{ ownerId: "a", draftId: "old", expiresAt: past }], lockExpirations: { "legacy-draft": past, confirmed: past } });
    expect((await sweep(sweepReq())).status).toBe(200);
    const room = await read("rooms", "room-a");
    expect(room.occupants.map(o => o.id)).toEqual(["confirmed", "legacy-confirmed"]);
    expect(room.locks).toEqual([]);
    expect(room.lockExpirations).toEqual({});
  });
  it("re-reads a room when a new hold arrives during sweeping", async () => {
    await seed("rooms", "room-a", { ...(await read("rooms", "room-a")), locks: [{ draftId: "old", expiresAt: Date.now() - 1 }] });
    mocked.db.beforeCommit = () => reserve("amb-b", "new-draft");
    await sweep(sweepReq());
    expect((await read("rooms", "room-a")).locks.map(l => l.draftId)).toEqual(["new-draft"]);
    expect(mocked.db.conflicts).toBeGreaterThan(0);
  });
  it("preserves confirmation that races with sweeping", async () => {
    await seed("rooms", "room-a", { ...(await read("rooms", "room-a")), capacity: 2 });
    await reserve();
    const room = await read("rooms", "room-a");
    await seed("rooms", "room-a", { ...room, locks: [...room.locks, { draftId: "expired", expiresAt: Date.now() - 1 }] });
    mocked.db.beforeCommit = () => finalize();
    await sweep(sweepReq());
    const after = await read("rooms", "room-a");
    expect(after.occupants).toHaveLength(1);
    expect(after.locks).toHaveLength(0);
  });
});

describe("admin capacity and allocation", () => {
  it("stores hotel rates, signed adjustments and deposits atomically without repricing rooms", async () => {
    await seed("settings", "hotel_deposits", { Kabakum: 50 });
    const result = await manage(req({ action: "financials", hotels: [{ hotelId: "Detelina", defaultRate: 70, deposit: 100, adjustments: -20 }] }, "admin"));
    expect(result.status).toBe(200);
    expect(await read("settings", "hotel_financials")).toEqual({ Detelina: { defaultRate: 70, adjustments: -20 } });
    expect(await read("settings", "hotel_deposits")).toEqual({ Kabakum: 50, Detelina: 100 });
    expect((await read("rooms", "room-a")).pricePerPersonPerNight).toBe(60);
  });
  it("rejects invalid or unauthorized hotel settings without partial saves", async () => {
    const hotels = [{ hotelId: "Detelina", defaultRate: 70, deposit: 100, adjustments: 0 }];
    expect((await manage(req({ action: "financials", hotels }))).status).toBe(403);
    expect((await manage(req({ action: "financials", hotels: [...hotels, { hotelId: "Kabakum", defaultRate: -1, deposit: 0, adjustments: 0 }] }, "admin"))).status).toBe(400);
    expect(await read("settings", "hotel_financials")).toBeUndefined();
    expect(await read("settings", "hotel_deposits")).toBeUndefined();
  });
  it("preserves other hotels' settings during concurrent updates", async () => {
    const responses = await Promise.all(["Detelina", "Kabakum"].map(hotelId => manage(req({ action: "financials", hotels: [{ hotelId, defaultRate: 40, deposit: 20, adjustments: 5 }] }, "admin"))));
    expect(responses.map(response => response.status)).toEqual([200, 200]);
    expect(Object.keys(await read("settings", "hotel_financials")).sort()).toEqual(["Detelina", "Kabakum"]);
  });
  it("persists room board and negotiated rates and validates board values", async () => {
    const body = { action: "create", hotelId: "Detelina", roomNumber: "413", capacity: 3, roomType: "triple", board: "breakfast", pricePerPersonPerNight: 61.5 };
    const response = await manage(req(body, "admin"));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(await read("rooms", result.roomId)).toMatchObject({ board: "breakfast", pricePerPersonPerNight: 61.5, capacity: 3 });
    expect((await manage(req({ ...body, board: "unknown" }, "admin"))).status).toBe(400);
  });
  it("serializes capacity reduction against a second hold", async () => {
    await seed("rooms", "room-a", { ...(await read("rooms", "room-a")), capacity: 2 });
    await reserve();
    const results = await Promise.all([
      reserve("amb-b", "draft-b"),
      manage(req({ action: "update", roomId: "room-a", hotelId: "Detelina", roomNumber: "101", roomType: "single", capacity: 1, pricePerPersonPerNight: 60 }, "admin")),
    ]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    const after = await read("rooms", "room-a");
    expect(roomState(after).used).toBeLessThanOrEqual(after.capacity);
  });
  it("counts promoter holds when admins allocate the last bed", async () => {
    await seed("tickets", "manual", { userName: "Manual Guest", ticketID: "MANUAL", passType: "Full Pass", status: "used", roomId: null, days: 0 });
    const results = await Promise.all([reserve(), manage(req({ action: "assign", ticketId: "manual", roomId: "room-a" }, "admin"))]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(roomState(await read("rooms", "room-a")).used).toBe(1);
  });
  it("can allocate a checked-in pass with no previous accommodation", async () => {
    await seed("tickets", "used", { userName: "Checked In", ticketID: "USED12", passType: "Full Pass", status: "used", roomId: null, days: 0 });
    expect((await manage(req({ action: "assign", ticketId: "used", roomId: "room-a" }, "admin"))).status).toBe(200);
    expect(await read("tickets", "used")).toMatchObject({ roomId: "room-a", days: 3 });
  });
  it("only evicts an orphan after verifying there is no matching ticket", async () => {
    await seed("rooms", "room-a", { ...(await read("rooms", "room-a")), occupants: [{ id: "legacy-code" }] });
    await seed("tickets", "legacy-ticket", { ticketID: "legacy-code" });
    expect((await manage(req({ action: "evictOrphan", roomId: "room-a", occupantId: "legacy-code" }, "admin"))).status).toBe(409);
    mocked.db.write(mocked.db.collection("tickets").doc("legacy-ticket"), null, "delete");
    expect((await manage(req({ action: "evictOrphan", roomId: "room-a", occupantId: "legacy-code" }, "admin"))).status).toBe(200);
    expect((await read("rooms", "room-a")).occupants).toHaveLength(0);
  });
  it("counts held beds when reducing capacity or deleting", async () => {
    await reserve();
    expect((await manage(req({ action: "delete", roomId: "room-a" }, "admin"))).status).toBe(409);
    await seed("rooms", "room-a", { ...(await read("rooms", "room-a")), capacity: 2 });
    await reserve("amb-b", "draft-b");
    expect((await manage(req({ action: "update", roomId: "room-a", hotelId: "Detelina", roomNumber: "101", roomType: "double", capacity: 1, pricePerPersonPerNight: 60 }, "admin"))).status).toBe(409);
  });
  it("reassigns and evicts while keeping the ticket and both rooms consistent", async () => {
    await reserve(); await finalize();
    const issued = (await mocked.db.collection("tickets").get()).docs[0];
    await seed("rooms", "room-b", { capacity: 2, hotelId: "Kabakum", roomNumber: "202", pricePerPersonPerNight: 50, occupants: [], locks: [] });
    expect((await manage(req({ action: "assign", ticketId: issued.id, roomId: "room-b", days: 4 }, "admin"))).status).toBe(200);
    expect((await read("rooms", "room-a")).occupants).toHaveLength(0);
    expect((await read("rooms", "room-b")).occupants[0].days).toBe(4);
    expect(await read("tickets", issued.id)).toMatchObject({ roomId: "room-b", accommodation: "Kabakum", accommodationPrice: 200 });
    expect((await manage(req({ action: "evict", ticketId: issued.id }, "admin"))).status).toBe(200);
    expect(await read("tickets", issued.id)).toMatchObject({ roomId: null, accommodation: "None", status: "active" });
  });
  it("blocks attendee holds for administratively blocked rooms", async () => {
    await manage(req({ action: "block", roomId: "room-a", isBlocked: true }, "admin"));
    expect((await reserve()).status).toBe(409);
    expect(roomState(await read("rooms", "room-a")).available).toBe(0);
  });
  it("limits public buyers to five passes per festival, counting passes in the cart", async () => {
    const year = (await import("@/lib/utils")).getActiveFestivalYear();
    for (const [id, status] of [["paid-1", "active"], ["paid-2", "active"], ["paid-3", "used"], ["cart", "pending"]]) await seed("tickets", id, { userId: "attendee", festivalYear: year, status });
    const buy = count => createTickets(req({ tickets: Array.from({ length: count }, () => ({ userName: "Public Guest", passType: "Full Pass" })) }, "attendee"));
    expect((await buy(2)).status).toBe(403);
    expect((await buy(1)).status).toBe(200);
  });
});

describe("two prices: hotel rate and promoter rate", () => {
  const setRates = (hotels, user = "admin") => manage(req({ action: "promoterRates", hotels }, user));

  it("saves promoter prices per hotel, mirrors them onto rooms and keeps hotel rates", async () => {
    await seed("rooms", "room-k", { hotelId: "Kabakum", roomNumber: "1", capacity: 2, pricePerPersonPerNight: 40, occupants: [], locks: [] });
    await seed("settings", "hotel_financials", { Detelina: { defaultRate: 60, adjustments: 5 } });
    expect((await setRates([{ hotelId: "Detelina", promoterRate: 70 }])).status).toBe(200);
    expect(await read("rooms", "room-a")).toMatchObject({ pricePerPersonPerNight: 60, promoterRate: 70 });
    expect((await read("rooms", "room-k")).promoterRate).toBeUndefined();
    expect(await read("settings", "hotel_financials")).toEqual({ Detelina: { defaultRate: 60, adjustments: 5, promoterRate: 70 } });
    // Saving hotel financials afterwards keeps the promoter price.
    await manage(req({ action: "financials", hotels: [{ hotelId: "Detelina", defaultRate: 62, deposit: 0, adjustments: 0 }] }, "admin"));
    expect((await read("settings", "hotel_financials")).Detelina).toEqual({ defaultRate: 62, adjustments: 0, promoterRate: 70 });
  });
  it("rejects invalid or unauthorized promoter prices", async () => {
    expect((await setRates([{ hotelId: "Detelina", promoterRate: 70 }], "amb-a")).status).toBe(403);
    for (const hotels of [[], [{ hotelId: "Nowhere", promoterRate: 70 }], [{ hotelId: "Detelina", promoterRate: -1 }], [{ hotelId: "Detelina", promoterRate: "70" }], [{ hotelId: "Detelina", promoterRate: 1 }, { hotelId: "Detelina", promoterRate: 2 }]]) {
      expect((await setRates(hotels)).status).toBe(400);
    }
    expect((await read("rooms", "room-a")).promoterRate).toBeUndefined();
  });
  it("charges promoters the promoter price when they register", async () => {
    await setRates([{ hotelId: "Detelina", promoterRate: 70 }]);
    await reserve();
    expect((await finalize()).status).toBe(200);
    const issued = (await mocked.db.collection("tickets").get()).docs[0].data();
    expect(issued).toMatchObject({ accommodationPrice: 210, days: 3 });
    expect((await read("rooms", "room-a")).occupants[0]).toMatchObject({ ticketID: issued.ticketID, promoterId: "amb-a", days: 3 });
  });
  it("gives new rooms the hotel's promoter price", async () => {
    await setRates([{ hotelId: "Detelina", promoterRate: 75 }]);
    const response = await manage(req({ action: "create", hotelId: "Detelina", roomNumber: "500", capacity: 2, roomType: "double", pricePerPersonPerNight: 55 }, "admin"));
    const { roomId } = await response.json();
    expect(await read("rooms", roomId)).toMatchObject({ pricePerPersonPerNight: 55, promoterRate: 75, isBlocked: false });
  });
  it("reprices active passes in the hotel when the promoter price changes, but not checked-in ones", async () => {
    await setRates([{ hotelId: "Detelina", promoterRate: 70 }]);
    await seed("tickets", "checked-in", { accommodation: "Detelina", status: "used", days: 3, accommodationPrice: 210 });
    await seed("tickets", "elsewhere", { accommodation: "Kabakum", status: "active", days: 3, accommodationPrice: 120 });
    await reserve(); await finalize();
    const issued = (await mocked.db.collection("tickets").get()).docs.find(doc => doc.data().ticketID);
    expect(issued.data().accommodationPrice).toBe(210);
    expect((await setRates([{ hotelId: "Detelina", promoterRate: 90 }])).status).toBe(200);
    expect((await read("tickets", issued.id)).accommodationPrice).toBe(270);
    expect((await read("tickets", "checked-in")).accommodationPrice).toBe(210);
    expect((await read("tickets", "elsewhere")).accommodationPrice).toBe(120);
  });
  it("keeps the current nightly price when nights change, and reprices a move to another hotel", async () => {
    await setRates([{ hotelId: "Detelina", promoterRate: 70 }]);
    await reserve(); await finalize();
    const issued = (await mocked.db.collection("tickets").get()).docs[0];
    await setRates([{ hotelId: "Detelina", promoterRate: 90 }]);
    expect((await manage(req({ action: "days", ticketId: issued.id, days: 4 }, "admin"))).status).toBe(200);
    expect(await read("tickets", issued.id)).toMatchObject({ days: 4, accommodationPrice: 360 });
    await seed("rooms", "room-k", { hotelId: "Kabakum", roomNumber: "1", capacity: 2, pricePerPersonPerNight: 40, promoterRate: 55, occupants: [], locks: [] });
    expect((await manage(req({ action: "assign", ticketId: issued.id, roomId: "room-k", days: 2 }, "admin"))).status).toBe(200);
    expect(await read("tickets", issued.id)).toMatchObject({ accommodation: "Kabakum", days: 2, accommodationPrice: 110 });
  });
  it("lets admins correct the hotel rate of an occupied room, and block it in the same save", async () => {
    await reserve(); await finalize();
    const update = { action: "update", roomId: "room-a", hotelId: "Detelina", roomNumber: "101", roomType: "single", capacity: 1, pricePerPersonPerNight: 65 };
    expect((await manage(req({ ...update, isBlocked: true }, "admin"))).status).toBe(200);
    expect(await read("rooms", "room-a")).toMatchObject({ pricePerPersonPerNight: 65, isBlocked: true });
    expect((await manage(req({ ...update, hotelId: "Kabakum" }, "admin"))).status).toBe(409);
    expect((await manage(req({ ...update, isBlocked: "yes" }, "admin"))).status).toBe(400);
  });
  it("rejects unknown actions, including the retired deposit action", async () => {
    for (const action of ["deposit", "toString", undefined]) expect((await manage(req({ action, hotelId: "Detelina", amount: 10 }, "admin"))).status).toBe(400);
  });
});

describe("one promoter cannot hold every bed", () => {
  // Seeds holds directly so the test does not need 100 rooms; only the draft records count.
  const seedHolds = async (owner, count, expiresAt = Date.now() + 5 * 60 * 1000) => {
    for (let i = 0; i < count; i++) await seed("room_drafts", draftKey(owner, `held-${i}`), { ownerId: owner, draftId: `held-${i}`, roomId: "elsewhere", state: "held", expiresAt, updatedAt: Date.now() });
  };

  it("refuses a new hold once 100 beds are held, without touching the room", async () => {
    await seedHolds("amb-a", 100);
    const response = await reserve("amb-a", "draft-new");
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "holdLimit" });
    expect((await read("rooms", "room-a")).locks).toEqual([]);
  });

  it("allows the 100th hold and lets a held guest move to another room", async () => {
    await seedHolds("amb-a", 99);
    expect((await reserve("amb-a", "draft-100")).status).toBe(200);
    await seed("rooms", "room-b", { hotelId: "Detelina", roomNumber: "102", capacity: 1, pricePerPersonPerNight: 60, occupants: [], locks: [], isBlocked: false });
    expect((await reserve("amb-a", "draft-100", "room-b")).status).toBe(200);
    expect((await reserve("amb-a", "draft-101", "room-a")).status).toBe(429);
  });

  it("does not count expired, released or finalized holds, or other promoters' holds", async () => {
    await seedHolds("amb-a", 100, Date.now() - 1000);
    await seedHolds("amb-b", 100);
    await seed("room_drafts", draftKey("amb-a", "done"), { ownerId: "amb-a", draftId: "done", state: "finalized", expiresAt: null });
    await seed("room_drafts", draftKey("amb-a", "gone"), { ownerId: "amb-a", draftId: "gone", state: "released", expiresAt: null });
    expect((await reserve("amb-a", "draft-new")).status).toBe(200);
  });

  it("does not limit superadmins", async () => {
    await seedHolds("admin", 100);
    expect((await reserve("admin", "draft-new")).status).toBe(200);
  });
});

describe("data retention for bed holds and registrations", () => {
  const days = value => Math.round((value.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
  it("expires held, released and finalized drafts a week later", async () => {
    expect((await reserve()).status).toBe(200);
    expect(days((await read("room_drafts", draftKey("amb-a", "draft-a"))).deleteAt)).toBe(7);
    expect((await finalize()).status).toBe(200);
    const finalized = await read("room_drafts", draftKey("amb-a", "draft-a"));
    expect(finalized.state).toBe("finalized");
    expect(days(finalized.deleteAt)).toBe(7);
  });
  it("expires the per-festival purchase guard after the festival", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-15T12:00:00Z")); // inside the sales window
    try {
      expect((await createTickets(req({ tickets: [{ userName: "Public Guest", passType: "Full Pass" }] }, "attendee"))).status).toBe(200);
      const [guard] = (await mocked.db.collection("ticket_purchase_guards").get()).docs.map(d => d.data());
      expect(days(guard.deleteAt)).toBe(400);
    } finally { vi.useRealTimers(); }
  });
});

describe("accommodation access per promoter", () => {
  it("refuses holds and stays to a promoter without access, but still lets them release a hold", async () => {
    for (const action of ["lock", "details"]) {
      const response = await lock(req({ action, roomId: "room-a", draftId: "draft-bg", name: "Test Dancer" }, "amb-bg"));
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "noAccommodationAccess" });
    }
    expect((await read("rooms", "room-a")).locks).toEqual([]);
    expect((await lock(req({ action: "unlock", draftIds: ["draft-bg"] }, "amb-bg"))).status).toBe(200);
  });
  it("lets a promoter without access register passes, but never with a room", async () => {
    const withRoom = await finalize([ticket("draft-bg")], "amb-bg");
    expect(withRoom.status).toBe(403);
    expect(await withRoom.json()).toEqual({ error: "noAccommodationAccess" });
    expect((await finalize([{ ...ticket("draft-bg2", null), accommodation: "Detelina" }], "amb-bg")).status).toBe(403);
    expect((await finalize([ticket("draft-bg3", null)], "amb-bg")).status).toBe(200);
    expect((await read("rooms", "room-a")).occupants).toEqual([]);
  });
  it("takes effect as soon as an admin removes access, and only for that promoter", async () => {
    expect((await reserve()).status).toBe(200);
    await seed("users", "amb-a", { role: "promoter", displayName: "amb-a", accommodationAccess: false });
    expect((await finalize()).status).toBe(403);
    expect((await reserve("amb-a", "draft-a2")).status).toBe(403);
    expect((await lock(req({ action: "unlock", draftIds: ["draft-a"] }))).status).toBe(200);
    expect((await reserve("amb-b", "draft-b")).status).toBe(200);
  });
  it("does not reserve a locked room for a promoter without access", async () => {
    const refused = await manage(req({ action: "block", roomId: "room-a", isBlocked: true, allowedPromoterIds: ["amb-bg"] }, "admin"));
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "invalidPromoter" });
  });
});

describe("locked rooms: reserved promoters and full admin control", () => {
  const lockFor = (ids, user = "admin") => manage(req({ action: "block", roomId: "room-a", isBlocked: true, allowedPromoterIds: ids }, user));

  it("lets a reserved promoter hold and register a bed in a locked room, and nobody else", async () => {
    expect((await lockFor(["amb-a"])).status).toBe(200);
    expect(await read("rooms", "room-a")).toMatchObject({ isBlocked: true, allowedPromoterIds: ["amb-a"] });
    expect((await reserve("amb-b", "draft-b")).status).toBe(409);
    expect((await reserve()).status).toBe(200);
    expect((await finalize()).status).toBe(200);
    expect((await read("rooms", "room-a")).occupants).toHaveLength(1);
    const room = await read("rooms", "room-a");
    expect(roomState(room, Date.now(), "amb-a").available).toBe(0);
    expect(roomState({ ...room, capacity: 2 }, Date.now(), "amb-a").available).toBe(1);
    expect(roomState({ ...room, capacity: 2 }, Date.now(), "amb-b").available).toBe(0);
  });
  it("refuses a registration if the promoter is taken off the list while holding a bed", async () => {
    await lockFor(["amb-a"]);
    await reserve();
    await lockFor([]);
    const response = await finalize();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "roomBlocked" });
  });
  it("clears the list on unlock, keeps it when relocked without one, and rejects non-promoters", async () => {
    await lockFor(["amb-a", "amb-b"]);
    expect((await manage(req({ action: "block", roomId: "room-a", isBlocked: true }, "admin"))).status).toBe(200);
    expect((await read("rooms", "room-a")).allowedPromoterIds).toEqual(["amb-a", "amb-b"]);
    expect((await manage(req({ action: "block", roomId: "room-a", isBlocked: false, allowedPromoterIds: ["amb-a"] }, "admin"))).status).toBe(200);
    expect(await read("rooms", "room-a")).toMatchObject({ isBlocked: false, allowedPromoterIds: [] });
    const refused = await lockFor(["attendee"]);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "invalidPromoter" });
    for (const ids of ["amb-a", ["amb-a", "amb-a"], ["a/b"], Array.from({ length: 51 }, (_, i) => `p${i}`)]) expect((await lockFor(ids)).status).toBe(400);
    expect((await lockFor(["amb-a"], "amb-a")).status).toBe(403);
  });
  it("saves the list on create and update", async () => {
    const created = await manage(req({ action: "create", hotelId: "Detelina", roomNumber: "600", capacity: 2, roomType: "double", pricePerPersonPerNight: 55, isBlocked: true, allowedPromoterIds: ["amb-b"] }, "admin"));
    const { roomId } = await created.json();
    expect(await read("rooms", roomId)).toMatchObject({ isBlocked: true, allowedPromoterIds: ["amb-b"] });
    const update = { action: "update", roomId, hotelId: "Detelina", roomNumber: "600", roomType: "double", capacity: 2, pricePerPersonPerNight: 55 };
    expect((await manage(req({ ...update, allowedPromoterIds: ["amb-a"] }, "admin"))).status).toBe(200);
    expect(await read("rooms", roomId)).toMatchObject({ isBlocked: true, allowedPromoterIds: ["amb-a"] });
    expect((await manage(req({ ...update, isBlocked: false }, "admin"))).status).toBe(200);
    expect(await read("rooms", roomId)).toMatchObject({ isBlocked: false, allowedPromoterIds: [] });
  });
  it("lets admins assign a pass holder to a locked room", async () => {
    await seed("tickets", "ticket-x", { userName: "LOCKED GUEST", ticketID: "ABC123", status: "active", passType: "Full Pass" });
    await lockFor([]);
    expect((await manage(req({ action: "assign", ticketId: "ticket-x", roomId: "room-a", days: 3 }, "admin"))).status).toBe(200);
    expect((await read("rooms", "room-a")).occupants[0]).toMatchObject({ ticketId: "ticket-x", name: "LOCKED GUEST" });
    expect(await read("tickets", "ticket-x")).toMatchObject({ roomId: "room-a", accommodation: "Detelina" });
  });
});

describe("room-only guests (no pass)", () => {
  beforeEach(() => seed("rooms", "room-b", { hotelId: "Kabakum", roomNumber: "202", capacity: 2, pricePerPersonPerNight: 50, occupants: [], locks: [], isBlocked: true }));
  const guestIn = async roomId => (await read("rooms", roomId)).occupants.find(occupant => occupant.roomOnly);

  it("adds a guest by name only, including to a locked room, and respects capacity", async () => {
    expect((await manage(req({ action: "addGuest", roomId: "room-b", name: " Maria Ivanova ", days: 2 }, "admin"))).status).toBe(200);
    const guest = await guestIn("room-b");
    expect(guest).toMatchObject({ roomOnly: true, name: "MARIA IVANOVA", days: 2, promoterId: null, passType: "" });
    expect(guest.guestId).toMatch(/^guest_/);
    expect(guest.id).toBe(guest.guestId);
    expect(guest.ticketId).toBeUndefined();
    expect((await mocked.db.collection("tickets").get()).docs).toHaveLength(0);
    expect((await manage(req({ action: "addGuest", roomId: "room-b", name: "Second Guest" }, "admin"))).status).toBe(200);
    expect((await read("rooms", "room-b")).occupants[1].days).toBe(3);
    expect((await manage(req({ action: "addGuest", roomId: "room-b", name: "Third Guest" }, "admin"))).status).toBe(409);
  });
  it("moves a guest, changes their nights and releases the bed", async () => {
    await manage(req({ action: "addGuest", roomId: "room-a", name: "Room Only" }, "admin"));
    const { guestId } = await guestIn("room-a");
    expect((await manage(req({ action: "moveGuest", guestId, sourceRoomId: "room-a", roomId: "room-b", days: 4 }, "admin"))).status).toBe(200);
    expect((await read("rooms", "room-a")).occupants).toEqual([]);
    expect(await guestIn("room-b")).toMatchObject({ guestId, days: 4, name: "ROOM ONLY" });
    expect((await manage(req({ action: "guestDays", guestId, sourceRoomId: "room-b", days: 5 }, "admin"))).status).toBe(200);
    expect((await guestIn("room-b")).days).toBe(5);
    expect((await manage(req({ action: "evictGuest", guestId, sourceRoomId: "room-b" }, "admin"))).status).toBe(200);
    expect((await read("rooms", "room-b")).occupants).toEqual([]);
  });
  it("rejects bad input, unknown guests, ticket occupants and non-admins", async () => {
    for (const name of ["", "A", "Name123", 42]) expect((await manage(req({ action: "addGuest", roomId: "room-a", name }, "admin"))).status).toBe(400);
    expect((await manage(req({ action: "addGuest", roomId: "room-a", name: "Some Body", days: 0 }, "admin"))).status).toBe(400);
    expect((await manage(req({ action: "addGuest", roomId: "room-a", name: "Some Body" }, "amb-a"))).status).toBe(403);
    expect((await manage(req({ action: "evictGuest", guestId: "guest_missing", sourceRoomId: "room-a" }, "admin"))).status).toBe(409);
    await reserve(); await finalize();
    const occupant = (await read("rooms", "room-a")).occupants[0];
    expect((await manage(req({ action: "evictGuest", guestId: occupant.id, sourceRoomId: "room-a" }, "admin"))).status).toBe(409);
    await manage(req({ action: "addGuest", roomId: "room-b", name: "Room Only" }, "admin"));
    const { guestId } = await guestIn("room-b");
    expect((await manage(req({ action: "evictOrphan", roomId: "room-b", occupantId: guestId }, "admin"))).status).toBe(409);
  });
});
