// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFirestore } from "./helpers/memory-firestore";

const state = vi.hoisted(() => ({ db: null, verify: vi.fn(), custom: vi.fn(), mail: vi.fn(), checkout: vi.fn(), event: vi.fn() }));
vi.mock("@/lib/firebase-admin", () => ({ get adminDb() { return state.db; }, adminAuth: { verifyIdToken: state.verify, createCustomToken: state.custom }, adminAppCheck: null }));
vi.mock("resend", () => ({ Resend: class { emails = { send: state.mail }; } }));
vi.mock("stripe", () => ({ default: class { checkout = { sessions: { create: state.checkout } }; webhooks = { constructEvent: state.event }; } }));
import { POST as send } from "@/app/api/send-ticket/route";
import { POST as reply } from "@/app/api/send-reply/route";
import { POST as checkout } from "@/app/api/checkout/route";
import { POST as createTickets } from "@/app/api/tickets/create/route";
import { POST as webhook } from "@/app/api/webhooks/stripe/route";
import { GET as sweepTickets } from "@/app/api/tickets/sweep/route";
import { POST as contact } from "@/app/api/contact/route";
import { GET as health } from "@/app/api/health/route";
import { POST as wallet } from "@/app/api/google-wallet/route";
import { POST as ticketPdf } from "@/app/api/tickets/pdf/route";
import { getActiveFestivalYear } from "@/lib/utils";
import { calculateFinalPrice, getPriceAtDate } from "@/lib/pricing";

const request = (body, uid = "owner", headers = {}) => new Request("http://localhost/api/test", { method: "POST", headers: { "Content-Type": "application/json", ...(uid ? { authorization: `Bearer ${uid}` } : {}), ...headers }, body: JSON.stringify(body) });
const seed = (collection, id, value) => state.db.collection(collection).doc(id).set(value);
const read = async (collection, id) => (await state.db.collection(collection).doc(id).get()).data();
const pdf = "data:application/pdf;base64," + Buffer.from("%PDF-1.4\nfixture").toString("base64");
const mailBody = { ticket: { id: "ticket" }, email: "owner@example.com", pdfAttachment: pdf };
const pass = () => ({ userId: "owner", userName: "TEST DANCER", status: "pending", passType: "Full Pass", price: getPriceAtDate("Full Pass"), guestEmail: "owner@example.com", ticketID: "ABC123", festivalYear: getActiveFestivalYear() });

beforeEach(async () => {
  vi.clearAllMocks();
  state.db = new MemoryFirestore();
  state.verify.mockImplementation(async token => {
    if (token === "invalid") throw new Error("revoked");
    return { uid: token, email: `${token}@example.com`, email_verified: token !== "unverified", firebase: { sign_in_provider: token === "guest" ? "anonymous" : "password" } };
  });
  state.mail.mockResolvedValue({});
  state.checkout.mockResolvedValue({ id: "cs_test", url: "https://checkout.stripe.com/test" });
  state.custom.mockResolvedValue("custom-token");
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("MAIL_FROM", "Summer Salsa Fest <tickets@mail.example.com>");
  vi.stubEnv("MAIL_REPLY_TO", "festival@example.com");
  vi.stubEnv("STRIPE_SECRET_KEY", "test-key");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "test-webhook");
  vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://festival.example");
  for (const [uid, role] of [["owner", "user"], ["other", "user"], ["admin", "admin"], ["root", "superadmin"]]) await seed("users", uid, { role, displayName: "Name " + uid, email: `${uid}@example.com` });
  await seed("tickets", "ticket", pass());
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("authentication precedes sensitive access", () => {
  for (const [name, handler] of Object.entries({ send, reply, checkout, health, wallet })) {
    it(`${name} rejects absent and revoked tokens`, async () => {
      expect((await handler(request({ guestSessionId: "owner", ...mailBody }, null))).status).toBe(401);
      expect((await handler(request({}, "invalid"))).status).toBe(401);
      expect(state.mail).not.toHaveBeenCalled();
      expect(state.checkout).not.toHaveBeenCalled();
    });
  }
  it("uses database roles and returns 403 for admin-only operations", async () => {
    expect((await reply(request({}))).status).toBe(403);
    expect((await health(request({}))).status).toBe(403);
  });
});

it("email requires ownership, payment, validated content, and limits duplicate sends", async () => {
  expect((await send(request(mailBody))).status).toBe(409);
  await seed("tickets", "ticket", { ...pass(), status: "active", userName: "<script>bad</script>" });
  expect((await send(request(mailBody, "other"))).status).toBe(403);
  expect((await send(request({ ...mailBody, email: "a@example.com,b@example.com" }))).status).toBe(400);
  expect((await send(request(mailBody))).status).toBe(200);
  expect(state.mail.mock.calls[0][0].html).toContain("&lt;script&gt;");
  expect(state.mail.mock.calls[0][0].html).not.toContain("<script>bad");
  expect((await read("tickets", "ticket")).emailSentCount).toBe(1);
  expect((await send(request(mailBody))).status).toBe(429);
});

describe("send-ticket cannot be used as an open mail relay", () => {
  const to = address => request({ ...mailBody, email: address });
  const wait = async () => { await state.db.collection("ticket_email_guards").doc("ticket").set({ nextAllowedAt: 0 }); };
  beforeEach(async () => { await seed("tickets", "ticket", { ...pass(), status: "active" }); });

  it("limits a pass to five different recipients, counting its stored address, and lets earlier ones repeat", async () => {
    for (const address of ["owner@example.com", "a@example.com", "b@example.com", "c@example.com", "d@example.com"]) {
      expect((await send(to(address))).status).toBe(200);
      await wait();
    }
    expect((await send(to("e@example.com"))).status).toBe(403);
    expect(await (await send(to("E@example.com"))).json()).toEqual({ error: "recipientLimit" });
    expect((await send(to("A@Example.com"))).status).toBe(200);
    expect(state.mail).toHaveBeenCalledTimes(6);
    expect((await read("tickets", "ticket")).emailRecipients).toEqual(["owner@example.com", "a@example.com", "b@example.com", "c@example.com", "d@example.com"]);
  });

  it("does not limit admins' recipients", async () => {
    await seed("tickets", "ticket", { ...pass(), status: "active", emailRecipients: ["1@x.com", "2@x.com", "3@x.com", "4@x.com", "5@x.com"] });
    expect((await send(request({ ...mailBody, email: "desk@example.com" }, "admin"))).status).toBe(200);
  });

  it("enforces a daily quota per account, across passes", async () => {
    for (let index = 0; index < 10; index++) {
      await seed("tickets", `t${index}`, { ...pass(), status: "active" });
      expect((await send(request({ ...mailBody, ticket: { id: `t${index}` } }))).status).toBe(200);
    }
    await seed("tickets", "t10", { ...pass(), status: "active" });
    const response = await send(request({ ...mailBody, ticket: { id: "t10" } }));
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "emailQuota" });
    expect(state.mail).toHaveBeenCalledTimes(10);
  });

  it("ignores any file sent by the browser and attaches the pass built on the server (audit 4.5)", async () => {
    const forged = "data:application/pdf;base64," + Buffer.from("%PDF-1.4\nmalware").toString("base64");
    expect((await send(request({ ...mailBody, pdfAttachment: forged, ticket: { id: "ticket", userName: "Someone Else", ticketID: "FORGED" } }))).status).toBe(200);
    const [attachment] = state.mail.mock.calls[0][0].attachments;
    expect(attachment).toMatchObject({ filename: `SummerSalsaFest_${getActiveFestivalYear()}_ABC123.pdf`, contentType: "application/pdf" });
    expect(attachment.content.subarray(0, 5).toString()).toBe("%PDF-");
    expect(attachment.content.toString("latin1")).not.toContain("malware");
    // The email describes the stored ticket, not what the browser claimed.
    expect(state.mail.mock.calls[0][0].html).toContain("ABC123");
    expect(state.mail.mock.calls[0][0].html).not.toContain("FORGED");
    expect(state.mail.mock.calls[0][0].text).toContain("TEST DANCER");
  });

  it("writes the email and the pass in the language asked for", async () => {
    expect((await send(request({ ...mailBody, locale: "bg" }))).status).toBe(200);
    expect(state.mail.mock.calls[0][0].subject).toContain("Вашият пас");
    expect(state.mail.mock.calls[0][0].attachments[0].content.toString("latin1")).toContain("/Lang (bg)");
    await wait();
    expect((await send(request({ ...mailBody, locale: "xx" }))).status).toBe(200);
    expect(state.mail.mock.calls[1][0].subject).toContain("Your Summer Salsa Fest");
  });

  it("sends from the festival's verified address with replies going to its inbox", async () => {
    expect((await send(to("owner@example.com"))).status).toBe(200);
    expect(state.mail.mock.calls[0][0]).toMatchObject({ from: "Summer Salsa Fest <tickets@mail.example.com>", replyTo: "festival@example.com", to: "owner@example.com" });
    expect(state.mail.mock.calls[0][1].idempotencyKey).toMatch(/^[0-9a-f]{64}$/);
  });

  it("gives back the quota, cooldown and new recipient when the email cannot be delivered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.mail.mockResolvedValueOnce({ data: null, error: { name: "validation_error", message: "domain not verified" } });
    const response = await send(to("new@example.com"));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "mailFailed" });
    expect((await read("ticket_email_quotas", `owner_${new Date().toISOString().slice(0, 10)}`)).count).toBe(0);
    expect((await read("ticket_email_guards", "ticket")).nextAllowedAt).toBe(0);
    expect((await read("tickets", "ticket")).emailRecipients).toEqual(["owner@example.com"]);
    expect((await read("tickets", "ticket")).emailSentCount).toBeUndefined();
    // Nothing is waiting, so the owner can try again at once.
    expect((await send(to("new@example.com"))).status).toBe(200);
    expect((await read("tickets", "ticket")).emailSentCount).toBe(1);
  });

  it("also gives it back when the provider cannot be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.mail.mockRejectedValueOnce(new Error("fetch failed"));
    expect((await send(to("owner@example.com"))).status).toBe(502);
    expect((await read("ticket_email_quotas", `owner_${new Date().toISOString().slice(0, 10)}`)).count).toBe(0);
  });

  it("answers 503 before counting anything when mail is not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await send(to("owner@example.com"))).status).toBe(503);
    expect(state.mail).not.toHaveBeenCalled();
    expect(await read("ticket_email_quotas", `owner_${new Date().toISOString().slice(0, 10)}`)).toBeUndefined();
  });

  it("refuses before sending when the ticket is someone else's, without using the owner's quota", async () => {
    expect((await send(request(mailBody, "other"))).status).toBe(403);
    expect(await read("ticket_email_quotas", `other_${new Date().toISOString().slice(0, 10)}`)).toBeUndefined();
  });
});

describe("pass PDF download (audit 4.5)", () => {
  it("serves the server-built PDF to the owner and admins only, for paid passes", async () => {
    expect((await ticketPdf(request({ id: "ticket" }, null))).status).toBe(401);
    expect((await ticketPdf(request({ id: "ticket" }))).status).toBe(409);
    await seed("tickets", "ticket", { ...pass(), status: "active" });
    expect((await ticketPdf(request({ id: "ticket" }, "other"))).status).toBe(403);
    expect((await ticketPdf(request({ id: "missing" }))).status).toBe(404);
    expect((await ticketPdf(request({ id: "../ticket" }))).status).toBe(400);
    for (const uid of ["owner", "admin"]) {
      const response = await ticketPdf(request({ id: "ticket", locale: "bg" }, uid));
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/pdf");
      expect(response.headers.get("content-disposition")).toBe(`attachment; filename="SummerSalsaFest_${getActiveFestivalYear()}_ABC123.pdf"`);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(Buffer.from(await response.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    }
  });
});

it("does not mark a failed email as sent", async () => {
  await seed("tickets", "ticket", { ...pass(), status: "active" });
  state.mail.mockRejectedValueOnce(new Error("SMTP failed"));
  expect((await send(request(mailBody))).status).toBe(502);
  expect((await read("tickets", "ticket")).emailSentCount).toBeUndefined();
});

it("escapes reply HTML and authorizes profile-based admin roles", async () => {
  const response = await reply(request({ email: "user@example.com", name: "<img>", subject: "Test", replyText: "<script>bad</script>", originalMessage: "<a>link</a>" }, "admin"));
  expect(response.status).toBe(200);
  expect(state.mail.mock.calls[0][0].html).not.toContain("<script>");
});

it("checkout checks ownership, status and duplicate IDs, and ignores untrusted origins", async () => {
  expect((await checkout(request({ items: [{ id: "ticket" }] }, "other"))).status).toBe(403);
  expect((await checkout(request({ items: [{ id: "ticket" }, { id: "ticket" }] }))).status).toBe(400);
  expect((await checkout(request({ items: [{ id: "ticket", price: 0 }] }, "owner", { origin: "https://attacker.example" }))).status).toBe(200);
  const payload = state.checkout.mock.calls[0][0];
  expect(payload.success_url).toMatch(/^https:\/\/festival\.example\//);
  expect(payload.line_items[0].price_data.unit_amount).toBe(calculateFinalPrice("Full Pass", true) * 100);
});

describe("the five-passes-per-festival limit cannot be bypassed", () => {
  const add = (count, uid = "owner") => createTickets(request({ tickets: Array.from({ length: count }, () => ({ userName: "Test Dancer", passType: "Full Pass" })) }, uid));
  const pay = (ids, uid = "owner") => checkout(request({ items: ids.map(id => ({ id })) }, uid));
  const seedMany = async (prefix, count, status) => { for (let i = 0; i < count; i++) await seed("tickets", prefix + i, { ...pass(), status }); };
  beforeEach(async () => {
    // Inside the sales window, so the test does not depend on today's date.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-15T12:00:00Z"));
    await state.db.collection("tickets").doc("ticket").set({ ...pass(), userId: "someone-else" });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("counts passes waiting in the cart when adding new ones", async () => {
    expect((await add(3)).status).toBe(200);
    expect((await add(3)).status).toBe(403);
    expect(await (await add(3)).json()).toEqual({ error: "purchaseLimit" });
    expect((await add(2)).status).toBe(200);
    expect((await add(1)).status).toBe(403);
  });

  it("counts paid and checked-in passes together with the cart", async () => {
    await seedMany("paid", 2, "active");
    await seedMany("used", 1, "used");
    expect((await add(3)).status).toBe(403);
    expect((await add(2)).status).toBe(200);
  });

  it("refuses a checkout that would go over the limit, even for carts filled before the fix", async () => {
    await seedMany("cart", 6, "pending");
    expect((await pay(["cart0", "cart1", "cart2", "cart3", "cart4", "cart5"])).status).toBe(403);
    await seedMany("paid", 2, "active");
    expect((await pay(["cart0", "cart1", "cart2", "cart3"])).status).toBe(403);
    expect((await pay(["cart0", "cart1", "cart2"])).status).toBe(200);
    expect(state.checkout).toHaveBeenCalledTimes(1);
  });

  it("does not count other people's or other festivals' passes", async () => {
    await seedMany("theirs", 5, "active");
    for (let i = 0; i < 5; i++) await seed("tickets", "theirs" + i, { ...pass(), status: "active", userId: "other" });
    for (let i = 0; i < 5; i++) await seed("tickets", "old" + i, { ...pass(), status: "used", festivalYear: 2020 });
    expect((await add(5)).status).toBe(200);
  });
});

it("checkout requires a confirmed email address before creating a Stripe session", async () => {
  await seed("tickets", "mine", { ...pass(), userId: "unverified" });
  const response = await checkout(request({ items: [{ id: "mine" }] }, "unverified"));
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "emailUnverified" });
  expect(state.checkout).not.toHaveBeenCalled();
  expect((await read("tickets", "mine")).pendingCheckoutId).toBeUndefined();
});

it("webhook verifies payment amount and session binding and does not reactivate used tickets on retry", async () => {
  const event = { id: "evt_test", type: "checkout.session.completed", data: { object: { id: "cs_test", payment_status: "unpaid", amount_total: 100, currency: "eur", metadata: { checkoutSessionId: "session" } } } };
  state.event.mockReturnValue(event);
  await seed("checkout_sessions", "session", { userId: "owner", ticketIds: ["ticket"], status: "pending", stripeSessionId: "cs_test", amountTotal: 200, currency: "eur" });
  expect((await webhook(request({}))).status).toBe(200);
  expect((await read("tickets", "ticket")).status).toBe("pending");
  event.data.object.payment_status = "paid";
  // A mismatched amount is logged for manual review; 200 stops Stripe retrying a logical error.
  expect((await webhook(request({}))).status).toBe(200);
  expect((await read("tickets", "ticket")).status).toBe("pending");
  const review = await state.db.collection("failed_payments_review").get();
  expect(review.docs.map(doc => doc.data().error)).toEqual(["paymentMismatch"]);
  event.data.object.amount_total = 200;
  expect((await webhook(request({}))).status).toBe(200);
  await seed("tickets", "ticket", { ...pass(), status: "used" });
  expect((await webhook(request({}))).status).toBe(200);
  expect((await read("tickets", "ticket")).status).toBe("used");
  state.event.mockImplementationOnce(() => { throw new Error("bad signature"); });
  expect((await webhook(request({}))).status).toBe(400);
});

it("an expired checkout leaves tickets that a newer checkout is paying for", async () => {
  await seed("ticket_codes", "ABC123", { ticketId: "ticket" });
  const start = async () => { expect((await checkout(request({ items: [{ id: "ticket" }] }))).status).toBe(200); return (await read("tickets", "ticket")).pendingCheckoutId; };
  const first = await start();
  const second = await start();
  expect(second).not.toBe(first);
  const expire = id => { state.event.mockReturnValue({ id: "evt_" + id, type: "checkout.session.expired", data: { object: { id: "cs_test", metadata: { checkoutSessionId: id } } } }); return webhook(request({})); };
  expect((await expire(first)).status).toBe(200);
  expect(await read("tickets", "ticket")).toBeDefined();
  expect((await expire(second)).status).toBe(200);
  expect(await read("tickets", "ticket")).toBeUndefined();
  expect(await read("ticket_codes", "ABC123")).toBeUndefined();
});

it("the sweep removes stale unpaid tickets and their codes, but not ones being paid for", async () => {
  const hoursAgo = hours => new Date(Date.now() - hours * 3600000).toISOString();
  await seed("tickets", "stale", { ...pass(), ticketID: "OLD111", purchaseDate: hoursAgo(5) });
  await seed("ticket_codes", "OLD111", { ticketId: "stale" });
  await seed("tickets", "paying", { ...pass(), ticketID: "PAY222", purchaseDate: hoursAgo(5), pendingCheckoutAt: hoursAgo(0.5) });
  await seed("tickets", "fresh", { ...pass(), ticketID: "NEW333", purchaseDate: hoursAgo(1) });
  vi.stubEnv("CRON_SECRET", "cron-secret-for-tests");
  const run = auth => sweepTickets(new Request("http://localhost/api/tickets/sweep", { headers: auth ? { authorization: auth } : {} }));
  expect((await run()).status).toBe(401);
  // A wrong secret is treated as a login token; the mock accepts it as a plain user, so 403.
  expect((await run("Bearer wrong-secret-for-tests")).status).toBe(403);
  expect(await read("tickets", "stale")).toBeDefined();
  expect(await (await run("Bearer cron-secret-for-tests")).json()).toEqual({ success: true, deleted: 1 });
  expect(await read("tickets", "stale")).toBeUndefined();
  expect(await read("ticket_codes", "OLD111")).toBeUndefined();
  expect(await read("tickets", "paying")).toBeDefined();
  expect(await read("tickets", "fresh")).toBeDefined();
});

describe("cron jobs fail closed without a configured secret", () => {
  const run = (auth, handler = sweepTickets) => handler(new Request("http://localhost/api/sweep", { headers: auth ? { authorization: auth } : {} }));
  beforeEach(async () => {
    await seed("tickets", "stale", { ...pass(), purchaseDate: new Date(Date.now() - 5 * 3600000).toISOString() });
  });

  it("rejects 'Bearer undefined' and an empty bearer when CRON_SECRET is unset or blank", async () => {
    for (const secret of [undefined, ""]) {
      vi.stubEnv("CRON_SECRET", secret);
      for (const header of ["Bearer undefined", "Bearer ", "Bearer", null]) {
        expect([401, 403]).toContain((await run(header)).status);
      }
    }
    expect(await read("tickets", "stale")).toBeDefined();
  });

  it("ignores a secret too short to be safe", async () => {
    vi.stubEnv("CRON_SECRET", "short");
    expect([401, 403]).toContain((await run("Bearer short")).status);
    expect(await read("tickets", "stale")).toBeDefined();
  });

  it("still lets a superadmin run the job by hand, and refuses other roles", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    expect((await run("Bearer owner")).status).toBe(403);
    expect((await run("Bearer admin")).status).toBe(403);
    expect(await (await run("Bearer root")).json()).toEqual({ success: true, deleted: 1 });
  });
});

it("contact accepts logged-out visitors, validates input and throttles per address", async () => {
  const body = { name: "User", email: "user@example.com", category: "Tickets", subject: "Question", message: "A question" };
  const from = (ip, payload = body) => contact(request(payload, null, { "x-forwarded-for": `${ip}, 10.0.0.1` }));
  expect((await from("1.1.1.1", { ...body, message: "x".repeat(10001) })).status).toBe(400);
  expect((await from("1.1.1.1", { ...body, email: "a@b.c,d@e.f" })).status).toBe(400);
  for (let sent = 0; sent < 5; sent++) expect((await from("1.1.1.1")).status).toBe(200);
  expect((await from("1.1.1.1")).status).toBe(429);
  expect((await from("2.2.2.2")).status).toBe(200);
  expect((await state.db.collection("contact_messages").get()).size).toBe(6);
});

describe("data retention: bookkeeping documents expire, payment records do not", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const days = value => Math.round((value.getTime() - Date.now()) / DAY);
  const docs = async name => (await state.db.collection(name).get()).docs.map(d => d.data());

  it("stores contact visitors as a keyed hash that expires", async () => {
    const { createHash, createHmac } = await import("node:crypto");
    vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
    const body = { name: "User", email: "user@example.com", category: "Tickets", subject: "Question", message: "A question" };
    expect((await contact(request(body, null, { "x-forwarded-for": "3.3.3.3" }))).status).toBe(200);
    const ids = (await state.db.collection("contact_guards").get()).docs.map(d => d.id);
    expect(ids).toEqual([createHmac("sha256", "test-ip-secret").update("3.3.3.3").digest("hex")]);
    expect(ids[0]).not.toBe(createHash("sha256").update("3.3.3.3").digest("hex"));
    expect(days((await docs("contact_guards"))[0].deleteAt)).toBe(2);
  });

  it("expires the ticket email cooldown and quota", async () => {
    await seed("tickets", "ticket", { ...pass(), status: "active" });
    expect((await send(request(mailBody))).status).toBe(200);
    expect(days((await read("ticket_email_guards", "ticket")).deleteAt)).toBe(2);
    const [quota] = await docs("ticket_email_quotas");
    expect(days(quota.deleteAt)).toBe(2);
    expect(quota.expiresAt).toBeUndefined();
  });

  it("expires unpaid checkouts but keeps paid ones as payment records", async () => {
    expect((await checkout(request({ items: [{ id: "ticket" }] }))).status).toBe(200);
    const sessionId = (await read("tickets", "ticket")).pendingCheckoutId;
    expect(days((await read("checkout_sessions", sessionId)).deleteAt)).toBe(30);
    const amount = calculateFinalPrice("Full Pass", true) * 100;
    state.event.mockReturnValue({ id: "evt_paid", type: "checkout.session.completed", data: { object: { id: "cs_test", payment_status: "paid", amount_total: amount, currency: "eur", metadata: { checkoutSessionId: sessionId } } } });
    expect((await webhook(request({}))).status).toBe(200);
    const paid = await read("checkout_sessions", sessionId);
    expect(paid.status).toBe("completed");
    expect(paid.deleteAt).toBeNull();
  });

  it("logs failed payments without the customer's personal data", async () => {
    await seed("checkout_sessions", "session", { userId: "owner", ticketIds: ["ticket"], status: "pending", stripeSessionId: "cs_test", amountTotal: 200, currency: "eur" });
    state.event.mockReturnValue({ id: "evt_bad", type: "checkout.session.completed", data: { object: { id: "cs_test", payment_status: "paid", amount_total: 100, currency: "eur", customer_details: { name: "Jane Doe", email: "jane@example.com", address: { line1: "Street 1" } }, metadata: { checkoutSessionId: "session" } } } });
    expect((await webhook(request({}))).status).toBe(200);
    const [entry] = await docs("failed_payments_review");
    expect(entry).toMatchObject({ error: "paymentMismatch", checkoutSessionId: "session", stripeSessionId: "cs_test", amount: 100, currency: "eur", stripeEventId: "evt_bad" });
    expect(JSON.stringify(entry)).not.toMatch(/jane|Jane|Street/);
    expect(entry.rawEventData).toBeUndefined();
  });
});
