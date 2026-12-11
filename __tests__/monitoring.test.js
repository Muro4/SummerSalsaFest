// @vitest-environment node
// Audit 4.3: refused requests are logged and counted per day, route and reason; a daily digest
// emails an alert when a category crosses its threshold; the health check shows today's numbers.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFirestore } from "./helpers/memory-firestore";

const state = vi.hoisted(() => ({ db: null, verify: vi.fn(), mail: vi.fn() }));
vi.mock("@/lib/firebase-admin", () => ({ get adminDb() { return state.db; }, adminAuth: { verifyIdToken: state.verify }, adminAppCheck: null }));
vi.mock("resend", () => ({ Resend: class { emails = { send: state.mail }; } }));
import { ApiError, apiError } from "@/lib/room-server";
import { ALERT_THRESHOLDS, categoryOf, securitySummary, statsDay } from "@/lib/monitoring";
import { GET as digest } from "@/app/api/security/digest/route";
import { GET as health } from "@/app/api/health/route";

const CRON = "cron-secret-for-tests";
const req = (path, headers = {}) => new Request(`http://localhost${path}`, { headers });
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const DAY = "2027-03-01";
const shard = (n, counts) => state.db.collection("security_stats").doc(`${DAY}_${n}`).set({ day: DAY, counts });

let warn;
beforeEach(async () => {
  vi.clearAllMocks();
  state.db = new MemoryFirestore();
  state.verify.mockImplementation(async token => ({ uid: token, email: `${token}@example.com`, email_verified: true, firebase: { sign_in_provider: "password" } }));
  state.mail.mockResolvedValue({});
  vi.stubEnv("CRON_SECRET", CRON);
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("MAIL_FROM", "Summer Salsa Fest <alerts@mail.example.com>");
  vi.stubEnv("MAIL_REPLY_TO", "festival@example.com");
  for (const [uid, role] of [["owner", "user"], ["root", "superadmin"]]) await state.db.collection("users").doc(uid).set({ role });
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); warn.mockRestore(); });

describe("counting refused requests", () => {
  it("logs one JSON line and counts it per day, route and reason", async () => {
    const response = apiError(new ApiError("rateLimited", 429), req("/api/contact?email=secret@example.com"));
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "rateLimited" });
    await flush();
    const line = JSON.parse(warn.mock.calls.find(([l]) => l.startsWith("{"))[0]);
    expect(line).toMatchObject({ type: "security_event", route: "/api/contact", status: 429, code: "rateLimited" });
    // No query string, address, user or body in the log.
    expect(JSON.stringify(line)).not.toContain("secret@example.com");
    const summary = await securitySummary(statsDay());
    expect(summary.totals).toEqual({ rateLimited: 1 });
    expect(summary.top).toEqual([{ key: "api_contact 429_rateLimited", count: 1 }]);
  });

  it("adds up repeated events and unexpected errors", async () => {
    for (let i = 0; i < 3; i++) apiError(new ApiError("unauthorized", 401), req("/api/checkout"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(apiError(new Error("boom"), req("/api/send-ticket")).status).toBe(500);
    apiError(new SyntaxError("bad json"), req("/api/rooms/lock"));
    await flush();
    expect((await securitySummary(statsDay())).totals).toEqual({ unauthorized: 3, serverError: 1, invalidInput: 1 });
  });

  it("does not count routine outcomes (404 not found, 409 conflicts)", async () => {
    apiError(new ApiError("notFound", 404), req("/api/tickets/edit"));
    apiError(new ApiError("salesPaused", 409), req("/api/tickets/create"));
    await flush();
    expect(warn).not.toHaveBeenCalled();
    expect((await securitySummary(statsDay())).totals).toEqual({});
  });

  it("sorts reasons into alert categories", () => {
    expect(categoryOf("401_appCheckFailed")).toBe("appCheckFailed");
    expect(categoryOf("401_unauthorized")).toBe("unauthorized");
    expect(categoryOf("403_forbidden")).toBe("forbidden");
    expect(categoryOf("413_tooLarge")).toBe("invalidInput");
    expect(categoryOf("503_unavailable")).toBe("serverError");
    expect(categoryOf("report_script_src_elem")).toBe("cspViolation");
    expect(categoryOf("monitor_appCheck_missing_token")).toBe("appCheckMonitor");
  });
});

describe("daily digest", () => {
  const overLimit = { api_contact: { "429_rateLimited": ALERT_THRESHOLDS.rateLimited + 1 } };

  it("runs only for the cron job or a superadmin", async () => {
    expect((await digest(req(`/api/security/digest?day=${DAY}`))).status).toBe(401);
    expect((await digest(req(`/api/security/digest?day=${DAY}`, { authorization: "Bearer wrong-secret-value" }))).status).toBe(403);
    expect((await digest(req(`/api/security/digest?day=${DAY}`, { authorization: "Bearer owner" }))).status).toBe(403);
    expect((await digest(req(`/api/security/digest?day=${DAY}`, { authorization: "Bearer root" }))).status).toBe(200);
    expect((await digest(req(`/api/security/digest?day=${DAY}`, { authorization: `Bearer ${CRON}` }))).status).toBe(200);
    expect((await digest(req(`/api/security/digest?day=../x`, { authorization: `Bearer ${CRON}` }))).status).toBe(400);
  });

  it("adds up the shards and stays quiet under the thresholds", async () => {
    await shard(0, { api_checkout: { "401_unauthorized": 5 } });
    await shard(7, { api_checkout: { "401_unauthorized": 2 }, api_contact: { "429_rateLimited": 1 } });
    const response = await digest(req(`/api/security/digest?day=${DAY}`, { authorization: `Bearer ${CRON}` }));
    expect(await response.json()).toMatchObject({ success: true, emailed: false, day: DAY, totals: { unauthorized: 7, rateLimited: 1 }, alerts: [] });
    expect(state.mail).not.toHaveBeenCalled();
  });

  it("emails one alert per day when a category crosses its threshold", async () => {
    vi.stubEnv("SECURITY_ALERT_EMAIL", "security@example.com");
    await shard(3, overLimit);
    const first = await (await digest(req(`/api/security/digest?day=${DAY}`, { authorization: `Bearer ${CRON}` }))).json();
    expect(first).toMatchObject({ emailed: true, alerts: [{ category: "rateLimited", count: 101, limit: 100 }] });
    expect(state.mail).toHaveBeenCalledTimes(1);
    expect(state.mail.mock.calls[0][0]).toMatchObject({ to: "security@example.com", subject: expect.stringContaining(DAY) });
    expect(state.mail.mock.calls[0][0].html).toContain("api_contact 429_rateLimited");
    // A retried cron run does not send it again.
    const second = await (await digest(req(`/api/security/digest?day=${DAY}`, { authorization: `Bearer ${CRON}` }))).json();
    expect(second.emailed).toBe(false);
    expect(state.mail).toHaveBeenCalledTimes(1);
  });

  it("tries again on the next run when the email could not be sent", async () => {
    await shard(1, overLimit);
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.mail.mockRejectedValueOnce(new Error("Daily user sending quota exceeded"));
    expect((await digest(req(`/api/security/digest?day=${DAY}`, { authorization: `Bearer ${CRON}` }))).status).toBe(502);
    const retry = await (await digest(req(`/api/security/digest?day=${DAY}`, { authorization: `Bearer ${CRON}` }))).json();
    expect(retry.emailed).toBe(true);
    expect(state.mail.mock.calls[1][0].to).toBe("festival@example.com");
  });

  it("checks yesterday (UTC) by default", async () => {
    const body = await (await digest(req("/api/security/digest", { authorization: `Bearer ${CRON}` }))).json();
    expect(body.day).toBe(statsDay(Date.now() - 24 * 60 * 60 * 1000));
  });
});

describe("health check", () => {
  it("shows today's refused requests and whether alerts can be sent", async () => {
    apiError(new ApiError("forbidden", 403), req("/api/admin/changes"));
    await flush();
    const { results } = await (await health(req("/api/health", { authorization: "Bearer root" }))).json();
    expect(results["Security Today"]).toEqual({ status: "pass", message: "forbidden 1" });
    expect(results["Security Alerts"]).toMatchObject({ status: "pass" });
    vi.stubEnv("CRON_SECRET", "");
    const again = await (await health(req("/api/health", { authorization: "Bearer root" }))).json();
    expect(again.results["Security Alerts"]).toMatchObject({ status: "warn", message: expect.stringContaining("CRON_SECRET") });
  });
});
