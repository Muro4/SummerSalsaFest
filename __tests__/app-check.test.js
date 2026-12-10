// @vitest-environment node
// Audit 4.2: the public routes check Firebase App Check tokens. Monitor mode (the default) only
// logs requests without a valid token; APP_CHECK_ENFORCE=true refuses them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFirestore } from "./helpers/memory-firestore";

const state = vi.hoisted(() => ({ db: null, verify: vi.fn(), appCheck: { verifyToken: vi.fn() }, appCheckOn: true }));
vi.mock("@/lib/firebase-admin", () => ({
  get adminDb() { return state.db; },
  adminAuth: { verifyIdToken: state.verify },
  get adminAppCheck() { return state.appCheckOn ? state.appCheck : null; },
}));
import { POST as contact } from "@/app/api/contact/route";
import { POST as createTickets } from "@/app/api/tickets/create/route";

const message = { name: "Visitor", email: "visitor@example.com", category: "Tickets", subject: "Tickets", message: "Hello" };
const post = (body, headers = {}) => new Request("http://localhost/api/test", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.5", ...headers }, body: JSON.stringify(body) });
const stored = async name => (await state.db.collection(name).get()).size;
const VALID = { "X-Firebase-AppCheck": "valid-token" };

let warn;
beforeEach(async () => {
  vi.clearAllMocks();
  state.db = new MemoryFirestore();
  state.appCheckOn = true;
  state.verify.mockImplementation(async token => ({ uid: token, email: `${token}@example.com`, email_verified: true, firebase: { sign_in_provider: "password" } }));
  state.appCheck.verifyToken.mockImplementation(async token => {
    if (token !== "valid-token") throw new Error("invalid");
    return { appId: "app", token: {} };
  });
  await state.db.collection("users").doc("owner").set({ role: "user" });
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); warn.mockRestore(); });

describe("monitor mode (default)", () => {
  it("still accepts requests without a token, and logs them", async () => {
    expect((await contact(post(message))).status).toBe(200);
    expect(await stored("contact_messages")).toBe(1);
    expect(warn).toHaveBeenCalledWith("App Check (not enforced): missing token on /api/contact");
  });

  it("logs invalid tokens without blocking, and stays quiet for valid ones", async () => {
    expect((await contact(post(message, { "X-Firebase-AppCheck": "forged" }))).status).toBe(200);
    expect(warn).toHaveBeenCalledWith("App Check (not enforced): invalid token on /api/contact");
    warn.mockClear();
    expect((await contact(post(message, VALID))).status).toBe(200);
    expect(state.appCheck.verifyToken).toHaveBeenCalledWith("valid-token");
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("enforced (APP_CHECK_ENFORCE=true)", () => {
  beforeEach(() => { vi.stubEnv("APP_CHECK_ENFORCE", "true"); });

  it("refuses contact messages without a valid token and stores nothing", async () => {
    for (const headers of [{}, { "X-Firebase-AppCheck": "forged" }]) {
      const response = await contact(post(message, headers));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "appCheckFailed" });
    }
    expect(await stored("contact_messages")).toBe(0);
    expect(await stored("contact_guards")).toBe(0);
    expect((await contact(post(message, VALID))).status).toBe(200);
    expect(await stored("contact_messages")).toBe(1);
  });

  it("refuses ticket creation without a valid token, even for a signed-in user", async () => {
    const body = { tickets: [{ userName: "Test Dancer", passType: "Full Pass" }] };
    const response = await createTickets(post(body, { authorization: "Bearer owner" }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "appCheckFailed" });
    expect(await stored("tickets")).toBe(0);
    expect(state.verify).not.toHaveBeenCalled();
    // With a valid token the request reaches the usual checks (sign-in, sales window, limits).
    const accepted = await createTickets(post(body, { authorization: "Bearer owner", ...VALID }));
    expect(accepted.status).not.toBe(401);
    expect(state.verify).toHaveBeenCalled();
  });

  it("fails closed when the server cannot verify tokens", async () => {
    state.appCheckOn = false;
    expect((await contact(post(message, VALID))).status).toBe(503);
    expect(await stored("contact_messages")).toBe(0);
  });

  it("only the exact value 'true' enforces", async () => {
    vi.stubEnv("APP_CHECK_ENFORCE", "1");
    expect((await contact(post(message))).status).toBe(200);
  });
});
