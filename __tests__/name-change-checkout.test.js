// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFirestore } from "./helpers/memory-firestore";

const state = vi.hoisted(() => ({ db: null, verify: vi.fn(), checkout: vi.fn(), retrieve: vi.fn(), event: vi.fn() }));
vi.mock("@/lib/firebase-admin", () => ({ get adminDb() { return state.db; }, adminAuth: { verifyIdToken: state.verify }, adminAppCheck: null }));
vi.mock("stripe", () => ({ default: class { checkout = { sessions: { create: state.checkout, retrieve: state.retrieve } }; webhooks = { constructEvent: state.event }; } }));
import { POST as nameCheckout } from "@/app/api/tickets/name-checkout/route";
import { POST as webhook } from "@/app/api/webhooks/stripe/route";
import { POST as confirmReturn } from "@/app/api/tickets/name-checkout/confirm/route";
import { userNameChangePolicy } from "@/lib/name-change";

const request = (body, uid = "owner") => new Request("http://localhost/api/test", { method: "POST", headers: { "Content-Type": "application/json", authorization: `Bearer ${uid}` }, body: JSON.stringify(body) });
const seed = (collection, id, value) => state.db.collection(collection).doc(id).set(value);
const read = async (collection, id) => (await state.db.collection(collection).doc(id).get()).data();
const at = iso => vi.setSystemTime(new Date(iso));
const pass = { userId: "owner", userName: "ANNA IVANOVA", status: "active", festivalYear: 2027, passType: "Full Pass", price: 140, ticketID: "ABC123", roomId: null };
const ask = (body = {}, uid) => nameCheckout(request({ ticketId: "ticket", name: "Maria Petrova", expectedFee: 25, ...body }, uid));
const sessionId = async () => (await state.db.collection("checkout_sessions").get()).docs[0].id;
const stripeEvent = (type, id, extra = {}) => state.event.mockReturnValue({ id: "evt_" + type, type, data: { object: { id: "cs_name", payment_status: "paid", amount_total: 2500, currency: "eur", metadata: { checkoutSessionId: id }, ...extra } } });

describe("attendee name-change policy", () => {
  it("charges €25 all year and closes after 27 July 23:59 in Sofia", () => {
    expect(userNameChangePolicy(2027, new Date("2027-01-15T12:00:00Z"))).toEqual({ status: "fee", allowed: true, fee: 25 });
    expect(userNameChangePolicy(2027, new Date("2027-07-27T23:59:59+03:00")).allowed).toBe(true);
    expect(userNameChangePolicy(2027, new Date("2027-07-28T00:00:00+03:00")).allowed).toBe(false);
    expect(userNameChangePolicy(undefined, new Date("2027-01-01")).allowed).toBe(false);
  });
});

describe("paid name change", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2027-03-01T12:00:00Z");
    state.db = new MemoryFirestore();
    state.verify.mockImplementation(async token => ({ uid: token, email: `${token}@example.com`, email_verified: token !== "unverified", firebase: { sign_in_provider: "password" } }));
    state.checkout.mockResolvedValue({ id: "cs_name", url: "https://checkout.stripe.com/name" });
    vi.stubEnv("STRIPE_SECRET_KEY", "test-key");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "test-webhook");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://festival.example");
    for (const [uid, role] of [["owner", "user"], ["other", "user"], ["unverified", "user"], ["amb", "ambassador"]]) await seed("users", uid, { role });
    await seed("tickets", "ticket", pass);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

  it("opens a €25 checkout without touching the ticket", async () => {
    const response = await ask();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: "https://checkout.stripe.com/name" });
    const payload = state.checkout.mock.calls[0][0];
    expect(payload.line_items[0].price_data.unit_amount).toBe(2500);
    expect(payload.success_url).toMatch(/^https:\/\/festival\.example\/account\?nameChange=/);
    expect(payload.customer_email).toBe("owner@example.com");
    const session = await read("checkout_sessions", await sessionId());
    expect(session).toMatchObject({ kind: "nameChange", userId: "owner", ticketId: "ticket", newName: "MARIA PETROVA", fee: 25, amountTotal: 2500, status: "pending", stripeSessionId: "cs_name" });
    expect((await read("tickets", "ticket")).userName).toBe("ANNA IVANOVA");
  });

  it("refuses other people's passes, promoters, unverified emails, bad input and the wrong fee", async () => {
    expect((await ask({}, "other")).status).toBe(403);
    expect((await ask({}, "amb")).status).toBe(403);
    await seed("tickets", "ticket-u", { ...pass, userId: "unverified" });
    expect((await nameCheckout(request({ ticketId: "ticket-u", name: "MARIA", expectedFee: 25 }, "unverified"))).status).toBe(403);
    expect((await ask({ name: "M4RIA" })).status).toBe(400);
    expect((await ask({ name: "anna ivanova" })).status).toBe(400);
    const wrongFee = await ask({ expectedFee: 0 });
    expect(wrongFee.status).toBe(409);
    expect((await wrongFee.json()).error).toBe("nameChangeFeeChanged");
    await seed("tickets", "ticket", { ...pass, status: "used" });
    expect((await ask()).status).toBe(409);
    expect(state.checkout).not.toHaveBeenCalled();
  });

  it("is open on 27 July and closed from 28 July", async () => {
    at("2027-07-27T23:50:00+03:00");
    expect((await ask()).status).toBe(200);
    at("2027-07-28T00:00:00+03:00");
    const response = await ask();
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("nameChangeClosed");
  });

  it("renames the pass only once Stripe confirms the payment, and only once", async () => {
    await seed("rooms", "room-a", { capacity: 2, occupants: [{ id: "ticket", ticketId: "ticket", name: "ANNA IVANOVA" }], locks: [] });
    await seed("tickets", "ticket", { ...pass, roomId: "room-a" });
    expect((await ask()).status).toBe(200);
    const id = await sessionId();

    stripeEvent("checkout.session.completed", id, { payment_status: "unpaid" });
    expect((await webhook(request({}))).status).toBe(200);
    expect((await read("tickets", "ticket")).userName).toBe("ANNA IVANOVA");

    stripeEvent("checkout.session.completed", id);
    expect((await webhook(request({}))).status).toBe(200);
    expect((await webhook(request({}))).status).toBe(200); // Stripe retry
    const ticket = await read("tickets", "ticket");
    expect(ticket).toMatchObject({ userName: "MARIA PETROVA", nameChangeFees: 25, status: "active", price: 140 });
    expect(ticket.nameChanges).toHaveLength(1);
    expect(ticket.nameChanges[0]).toMatchObject({ from: "ANNA IVANOVA", to: "MARIA PETROVA", fee: 25, changedBy: "owner", paidOnline: true, checkoutSessionId: id });
    expect((await read("rooms", "room-a")).occupants[0].name).toBe("MARIA PETROVA");
    expect(await read("checkout_sessions", id)).toMatchObject({ status: "completed", deleteAt: null });
  });

  it("leaves the name when the checkout expires and logs a paid change it cannot apply", async () => {
    expect((await ask()).status).toBe(200);
    const id = await sessionId();
    stripeEvent("checkout.session.expired", id);
    expect((await webhook(request({}))).status).toBe(200);
    expect(await read("tickets", "ticket")).toMatchObject({ userName: "ANNA IVANOVA" });
    expect((await read("checkout_sessions", id)).status).toBe("expired");

    expect((await ask({ name: "Elena Georgieva" })).status).toBe(200);
    const docs = (await state.db.collection("checkout_sessions").get()).docs;
    const second = docs.find(doc => doc.data().newName === "ELENA GEORGIEVA").id;
    await seed("tickets", "ticket", { ...pass, status: "used" }); // checked in before the payment arrived
    stripeEvent("checkout.session.completed", second);
    expect((await webhook(request({}))).status).toBe(200);
    expect((await read("tickets", "ticket")).userName).toBe("ANNA IVANOVA");
    const review = await state.db.collection("failed_payments_review").get();
    expect(review.docs.map(doc => doc.data())).toEqual([expect.objectContaining({ error: "nameChangeInactive", checkoutSessionId: second })]);
  });

  it("applies the change when the attendee returns from Stripe, even before the webhook", async () => {
    expect((await ask()).status).toBe(200);
    const id = await sessionId();
    const back = uid => confirmReturn(request({ checkoutId: id }, uid));

    state.retrieve.mockResolvedValue({ id: "cs_name", payment_status: "unpaid", amount_total: 2500, currency: "eur" });
    expect(await (await back()).json()).toEqual({ status: "pending" });
    expect((await read("tickets", "ticket")).userName).toBe("ANNA IVANOVA");

    expect((await back("other")).status).toBe(403);
    expect(state.retrieve).toHaveBeenCalledTimes(1);

    state.retrieve.mockResolvedValue({ id: "cs_name", payment_status: "paid", amount_total: 2500, currency: "eur" });
    expect(await (await back()).json()).toEqual({ status: "completed", userName: "MARIA PETROVA" });
    expect(state.retrieve).toHaveBeenCalledWith("cs_name");
    expect(await read("checkout_sessions", id)).toMatchObject({ status: "completed", confirmedOnReturn: true, deleteAt: null });

    // The webhook arriving afterwards changes nothing.
    stripeEvent("checkout.session.completed", id);
    expect((await webhook(request({}))).status).toBe(200);
    const ticket = await read("tickets", "ticket");
    expect(ticket).toMatchObject({ userName: "MARIA PETROVA", nameChangeFees: 25 });
    expect(ticket.nameChanges).toHaveLength(1);
    expect(await (await back()).json()).toEqual({ status: "completed", userName: "MARIA PETROVA" });
  });

  it("refuses a returned payment for the wrong amount and records it for review", async () => {
    expect((await ask()).status).toBe(200);
    const id = await sessionId();
    state.retrieve.mockResolvedValue({ id: "cs_name", payment_status: "paid", amount_total: 100, currency: "eur" });
    const response = await confirmReturn(request({ checkoutId: id }));
    expect(response.status).toBe(409);
    expect((await read("tickets", "ticket")).userName).toBe("ANNA IVANOVA");
    expect(await read("failed_payments_review", "return_" + id)).toMatchObject({ error: "paymentMismatch", checkoutSessionId: id });
  });
});
