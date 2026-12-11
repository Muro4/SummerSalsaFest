// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ send: vi.fn(), keys: [] }));
vi.mock("@/lib/firebase-admin", () => ({ adminDb: null, adminAuth: null, adminAppCheck: null }));
vi.mock("resend", () => ({ Resend: class { constructor(key) { state.keys.push(key); } emails = { send: state.send }; } }));
import { mailConfigured, mailReplyTo, sendMail } from "@/lib/mailer";

beforeEach(() => {
  vi.clearAllMocks();
  state.keys.length = 0;
  state.send.mockResolvedValue({ data: { id: "msg_1" }, error: null });
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("MAIL_FROM", "Summer Salsa Fest <tickets@mail.example.com>");
  vi.stubEnv("MAIL_REPLY_TO", "festival@example.com");
});
afterEach(() => vi.unstubAllEnvs());

describe("sendMail", () => {
  it("sends from the configured address and passes the pass attachment and reply-to through", async () => {
    const attachment = { filename: "pass.pdf", content: Buffer.from("%PDF-"), contentType: "application/pdf" };
    expect(await sendMail({ to: "a@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi", attachments: [attachment], idempotencyKey: "k1" })).toEqual({ id: "msg_1" });
    expect(state.keys).toEqual(["re_test"]);
    expect(state.send).toHaveBeenCalledWith(
      { from: "Summer Salsa Fest <tickets@mail.example.com>", to: "a@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi", replyTo: "festival@example.com", attachments: [attachment] },
      { idempotencyKey: "k1" },
    );
  });

  it("lets a caller choose a different reply-to", async () => {
    await sendMail({ to: "a@example.com", subject: "Hi", text: "Hi", replyTo: "desk@example.com" });
    expect(state.send.mock.calls[0][0].replyTo).toBe("desk@example.com");
    expect(state.send.mock.calls[0][1]).toBeUndefined();
  });

  it("keeps header values on one line", async () => {
    await sendMail({ to: "a@example.com\r\nbcc: x@example.com", subject: "Re: hello\r\nBcc: x@example.com", text: "Hi" });
    const [message] = state.send.mock.calls[0];
    expect(message.subject).toBe("Re: hello Bcc: x@example.com");
    expect(message.to).not.toMatch(/[\r\n]/);
  });

  it("throws mailFailed (502) when the provider refuses the message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.send.mockResolvedValueOnce({ data: null, error: { name: "validation_error", message: "The domain is not verified" } });
    await expect(sendMail({ to: "a@example.com", subject: "Hi", text: "Hi" })).rejects.toMatchObject({ code: "mailFailed", status: 502 });
  });

  it("throws mailFailed (502) when the provider cannot be reached, without logging the address", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    state.send.mockRejectedValueOnce(new Error("fetch failed"));
    await expect(sendMail({ to: "secret@example.com", subject: "Hi", text: "Hi" })).rejects.toMatchObject({ code: "mailFailed", status: 502 });
    expect(JSON.stringify(error.mock.calls)).not.toContain("secret@example.com");
  });

  it("refuses with 503 and sends nothing when mail is not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(mailConfigured()).toBe(false);
    await expect(sendMail({ to: "a@example.com", subject: "Hi", text: "Hi" })).rejects.toMatchObject({ code: "unavailable", status: 503 });
    expect(state.send).not.toHaveBeenCalled();
  });
});

describe("configuration", () => {
  it("needs both the key and the sender address", () => {
    expect(mailConfigured()).toBe(true);
    vi.stubEnv("MAIL_FROM", "");
    expect(mailConfigured()).toBe(false);
  });

  it("reads the reply-to address, or none", () => {
    expect(mailReplyTo()).toBe("festival@example.com");
    vi.stubEnv("MAIL_REPLY_TO", "");
    expect(mailReplyTo()).toBeUndefined();
  });

  it("prints instead of sending with MAIL_TRANSPORT=console, but never in production", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("MAIL_TRANSPORT", "console");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("MAIL_FROM", "");
    expect(mailConfigured()).toBe(true);
    expect(await sendMail({ to: "a@example.com", subject: "Hi", text: "Hi" })).toEqual({ id: "console" });
    expect(info).toHaveBeenCalledTimes(1);
    expect(state.send).not.toHaveBeenCalled();

    vi.stubEnv("NODE_ENV", "production");
    expect(mailConfigured()).toBe(false);
    await expect(sendMail({ to: "a@example.com", subject: "Hi", text: "Hi" })).rejects.toMatchObject({ status: 503 });
  });
});
