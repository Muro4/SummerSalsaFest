// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "@/lib/security-headers.mjs";
import { POST as cspReport } from "@/app/api/csp-report/route";

const header = (headers, key) => headers.find(h => h.key === key)?.value;
const directive = (policy, name) => policy.split("; ").find(d => d.startsWith(name + " "))?.split(" ").slice(1) || [];

describe("security headers", () => {
  const production = securityHeaders({ authDomain: "festival.firebaseapp.com" });

  it("keeps the existing protections", () => {
    expect(header(production, "X-Frame-Options")).toBe("DENY");
    expect(header(production, "X-Content-Type-Options")).toBe("nosniff");
    expect(header(production, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header(production, "Permissions-Policy")).toContain("camera=(self)");
  });

  it("adds HSTS in production only, and a popup-friendly opener policy", () => {
    expect(header(production, "Strict-Transport-Security")).toBe("max-age=63072000");
    expect(header(securityHeaders({ dev: true }), "Strict-Transport-Security")).toBeUndefined();
    expect(header(production, "Cross-Origin-Opener-Policy")).toBe("same-origin-allow-popups");
  });

  it("ships the CSP as report-only until it is switched to enforcing", () => {
    expect(header(production, "Content-Security-Policy")).toBeUndefined();
    expect(header(production, "Content-Security-Policy-Report-Only")).toContain("report-uri /api/csp-report");
    const enforced = securityHeaders({ authDomain: "festival.firebaseapp.com", enforce: true });
    expect(header(enforced, "Content-Security-Policy")).toBe(contentSecurityPolicy({ authDomain: "festival.firebaseapp.com" }));
    expect(header(enforced, "Content-Security-Policy-Report-Only")).toBeUndefined();
  });

  it("allows what the site really uses and nothing broader", () => {
    const policy = contentSecurityPolicy({ authDomain: "festival.firebaseapp.com" });
    expect(directive(policy, "frame-src")).toEqual(expect.arrayContaining(["https://festival.firebaseapp.com", "https://www.google.com"]));
    expect(directive(policy, "script-src")).toEqual(expect.arrayContaining(["https://www.googletagmanager.com", "https://apis.google.com"]));
    expect(directive(policy, "connect-src")).toEqual(expect.arrayContaining(["https://firestore.googleapis.com", "https://identitytoolkit.googleapis.com", "https://securetoken.googleapis.com"]));
    expect(directive(policy, "img-src")).toEqual(expect.arrayContaining(["data:", "blob:", "https://cdn.jsdelivr.net", "https://www.gstatic.com"]));
    // App Check: reCAPTCHA Enterprise and the token exchange (audit 4.2).
    expect(directive(policy, "script-src")).toEqual(expect.arrayContaining(["https://www.google.com/recaptcha/", "https://www.gstatic.com/recaptcha/"]));
    expect(directive(policy, "connect-src")).toContain("https://content-firebaseappcheck.googleapis.com");
    expect(directive(policy, "frame-src")).toContain("https://recaptcha.google.com");
    expect(directive(policy, "object-src")).toEqual(["'none'"]);
    expect(directive(policy, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(policy, "base-uri")).toEqual(["'self'"]);
    expect(policy).not.toMatch(/(^|\s)\*(\s|;|$)/);
    expect(directive(policy, "script-src")).not.toContain("'unsafe-eval'");
    expect(directive(contentSecurityPolicy({ dev: true }), "script-src")).toContain("'unsafe-eval'");
  });
});

describe("CSP report endpoint", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const post = body => cspReport(new Request("http://localhost/api/csp-report", { method: "POST", headers: { "Content-Type": "application/csp-report" }, body }));

  it("logs one short line per violation, without query strings", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await post(JSON.stringify({ "csp-report": { "document-uri": "https://site.example/en/cart?checkout=secret", "blocked-uri": "https://evil.example/x.js?token=abc", "effective-directive": "script-src-elem" } }));
    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledWith("CSP violation: script-src-elem blocked https://evil.example/x.js on https://site.example/en/cart");
  });

  it("accepts the Reporting API format and caps how many reports are logged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const reports = Array.from({ length: 50 }, () => ({ type: "csp-violation", body: { documentURL: "https://site.example/", blockedURL: "inline", effectiveDirective: "script-src-elem" } }));
    expect((await post(JSON.stringify(reports))).status).toBe(204);
    expect(warn.mock.calls.filter(([line]) => line.startsWith("CSP violation:"))).toHaveLength(10);
    // Plus one monitoring event for the whole report (audit 4.3).
    const events = warn.mock.calls.map(([line]) => line).filter(line => line.startsWith("{")).map(line => JSON.parse(line));
    expect(events).toMatchObject([{ type: "security_event", route: "/api/csp-report", status: "report", code: "script-src-elem" }]);
  });

  it("ignores malformed bodies and refuses oversized ones", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await post("not json")).status).toBe(204);
    expect((await post(JSON.stringify({ "csp-report": { "blocked-uri": "x".repeat(20_000) } }))).status).toBe(413);
    expect(warn).not.toHaveBeenCalled();
  });
});
