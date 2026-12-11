import "server-only";
import { Resend } from "resend";
import { ApiError } from "@/lib/room-server";

// The only place that knows how mail is delivered (Resend over HTTPS, from the festival's
// verified sending domain). Routes call sendMail() and never see the provider or its key.
//
//   RESEND_API_KEY  send-only API key
//   MAIL_FROM       e.g. Summer Salsa Fest <tickets@mail.example.com> (on the verified domain)
//   MAIL_REPLY_TO   where replies go (a real inbox); also the default security-alert recipient
//   MAIL_TRANSPORT  "console" prints mail instead of sending it; ignored in production

// Header values must stay on one line.
const clean = value => String(value ?? "").replace(/[\r\n]+/g, " ").trim();

const consoleTransport = () => process.env.MAIL_TRANSPORT === "console" && process.env.NODE_ENV !== "production";

export const mailConfigured = () => consoleTransport() || Boolean(process.env.RESEND_API_KEY && clean(process.env.MAIL_FROM));

export const mailReplyTo = () => clean(process.env.MAIL_REPLY_TO) || undefined;

function failed(error) {
  // Provider errors can carry the recipient, so log only what is needed to diagnose.
  console.error("Mail delivery failed:", error?.name || "Error", error?.message || "");
  return new ApiError("mailFailed", 502);
}

// Throws ApiError("unavailable", 503) when mail is not configured and ApiError("mailFailed", 502)
// when the provider refuses or cannot be reached, so callers can undo anything they counted.
export async function sendMail({ to, subject, html, text, attachments, replyTo, idempotencyKey }) {
  if (!mailConfigured()) throw new ApiError("unavailable", 503);
  const message = {
    from: clean(process.env.MAIL_FROM),
    to: clean(to),
    subject: clean(subject),
    html,
    text,
    replyTo: clean(replyTo) || mailReplyTo(),
    attachments,
  };

  if (consoleTransport()) {
    console.info(`[mail:console] to=${message.to} subject=${message.subject} attachments=${(attachments || []).map(a => a.filename).join(",") || "none"}`);
    return { id: "console" };
  }

  let result;
  try {
    const options = idempotencyKey ? { idempotencyKey: clean(idempotencyKey).slice(0, 256) } : undefined;
    result = await new Resend(process.env.RESEND_API_KEY).emails.send(message, options);
  } catch (error) {
    throw failed(error);
  }
  // The SDK reports refusals in the result instead of throwing.
  if (result?.error) throw failed(result.error);
  return { id: result?.data?.id };
}
