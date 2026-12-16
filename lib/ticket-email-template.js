import "server-only";
import { escapeHtml } from "@/lib/server-validation";
import { legalUrls } from "@/lib/legal-links";
import en from "@/messages/en.json";
import bg from "@/messages/bg.json";

// The email that carries the pass PDF (lib/ticket-pdf.js): same brand, same language.
// Table layout and inline styles, so it looks the same in Gmail, Outlook and phone mail apps.
const MESSAGES = { en, bg };
const PASS_KEYS = [["free", "passFree"], ["performers", "passPerformers"], ["full", "passFull"]];
const TEXT = {
  en: {
    subject: (year, pass) => `Your Summer Salsa Fest ${year} pass – ${pass}`,
    preheader: "Your festival pass is attached. Show its QR code at check-in.",
    hello: name => `Hi ${name},`,
    intro: pass => `Your <strong>${pass}</strong> for Summer Salsa Fest is attached to this email as a PDF.`,
    howTitle: "At check-in",
    how: "Show the QR code from the attached PDF, on your phone or printed, at the Info Desk at Varna Free University or at the Beach Fiesta. Bring a valid photo ID.",
    holder: "Pass holder", pass: "Pass", code: "Code", dates: "Dates", venue: "Venue",
    keep: "The code is valid for a single check-in. Keep it private.",
    help: "Questions? Just reply to this email.", see: "See you on the dance floor!",
    // Passes forwarded by a promoter or a friend reach people who never saw the checkout.
    legal: (terms, privacy) => `Using this pass means you accept our ${terms}. Your details are handled as described in our ${privacy}.`,
    terms: "Terms & Conditions", privacy: "Privacy Policy", termsShort: "Terms", privacyShort: "Privacy",
  },
  bg: {
    subject: (year, pass) => `Вашият пас за Summer Salsa Fest ${year} – ${pass}`,
    preheader: "Фестивалният ви пас е прикачен. Покажете QR кода при регистрацията.",
    hello: name => `Здравейте, ${name},`,
    intro: pass => `Вашият <strong>${pass}</strong> за Summer Salsa Fest е прикачен към това писмо като PDF.`,
    howTitle: "При регистрацията",
    how: "Покажете QR кода от прикачения PDF – на телефона си или разпечатан – на инфодеска във ВСУ или на Beach Fiesta. Носете валиден документ със снимка.",
    holder: "Притежател", pass: "Пас", code: "Код", dates: "Дати", venue: "Място",
    keep: "Кодът е валиден за едно регистриране. Пазете го.",
    help: "Въпроси? Просто отговорете на това писмо.", see: "До скоро на дансинга!",
    legal: (terms, privacy) => `С използването на този пас приемате ${terms}. Данните ви се обработват според ${privacy}.`,
    terms: "Общите условия", privacy: "Политиката за поверителност", termsShort: "Общи условия", privacyShort: "Поверителност",
  },
};

export function ticketEmail(ticket, locale = "en") {
  const lang = TEXT[locale] ? locale : "en";
  const t = TEXT[lang];
  const messages = MESSAGES[lang];
  const year = ticket.festivalYear || "";
  const key = PASS_KEYS.find(([match]) => String(ticket.passType || "").toLowerCase().includes(match))?.[1];
  const pass = (key && messages.Success?.[key]) || String(ticket.passType || "");
  const heroDate = messages.Index?.hero?.date || "";
  const dates = heroDate ? `${heroDate}${/\d$/.test(heroDate) && lang === "bg" ? "." : " "}${year}` : String(year);
  const venue = [messages.Info?.venue1Title, messages.Info?.venue1Addr].filter(Boolean).join(", ");
  const e = escapeHtml;
  const urls = legalUrls(lang);
  const link = (href, label, style = "color:#d03a78;font-weight:bold;text-decoration:underline") => `<a href="${e(href)}" style="${style}">${e(label)}</a>`;
  const row = (label, value, strong = false) => `<tr>
    <td style="padding:8px 0;border-bottom:1px solid #eef2f6;color:#64748b;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;font-weight:bold;width:120px;vertical-align:top">${e(label)}</td>
    <td style="padding:8px 0;border-bottom:1px solid #eef2f6;color:#0f172a;font-size:14px;${strong ? "font-weight:bold;letter-spacing:0.12em;" : ""}">${e(value)}</td></tr>`;

  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(t.subject(year, pass))}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${e(t.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
  <tr><td style="background:#0f172a;padding:28px 32px">
    <div style="width:26px;height:3px;background:#e84b8a;margin-bottom:14px"></div>
    <div style="color:#7dd3c0;font-size:11px;font-weight:bold;letter-spacing:0.2em;text-transform:uppercase">${e(dates)}</div>
    <div style="color:#ffffff;font-size:28px;font-weight:bold;letter-spacing:0.02em;margin-top:6px">SUMMER SALSA FEST <span style="color:#e84b8a">${e(year)}</span></div>
  </td></tr>
  <tr><td style="padding:28px 32px 8px;color:#1e293b;font-size:15px;line-height:1.6">
    <p style="margin:0 0 12px">${e(t.hello(ticket.userName))}</p>
    <p style="margin:0 0 20px">${t.intro(e(pass))}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      ${row(t.holder, ticket.userName)}${row(t.pass, pass)}${row(t.code, ticket.ticketID, true)}${row(t.dates, dates)}${venue ? row(t.venue, venue) : ""}
    </table>
  </td></tr>
  <tr><td style="padding:16px 32px 8px">
    <div style="background:#fdf2f8;border-left:3px solid #e84b8a;border-radius:8px;padding:14px 16px;color:#1e293b;font-size:14px;line-height:1.55">
      <strong style="display:block;margin-bottom:4px">${e(t.howTitle)}</strong>${e(t.how)}
      <div style="color:#64748b;font-size:12px;margin-top:8px">${e(t.keep)}</div>
    </div>
  </td></tr>
  <tr><td style="padding:16px 32px 28px;color:#1e293b;font-size:14px;line-height:1.6">
    <p style="margin:0 0 4px">${e(t.help)}</p>
    <p style="margin:0;font-weight:bold">${e(t.see)}<br><span style="color:#d03a78">Summer Salsa Fest</span></p>
  </td></tr>
  <tr><td style="padding:0 32px 24px">
    <p style="margin:0;padding-top:16px;border-top:1px solid #eef2f6;color:#64748b;font-size:12px;line-height:1.6">${t.legal(link(urls.terms, t.terms), link(urls.privacy, t.privacy))}</p>
  </td></tr>
</table>
<p style="color:#94a3b8;font-size:11px;margin:16px 0 0">Summer Salsa Fest · ТК Маламбо ДЗЗД · ssf.varna@gmail.com · ${link(urls.terms, t.termsShort, "color:#94a3b8;text-decoration:underline")} · ${link(urls.privacy, t.privacyShort, "color:#94a3b8;text-decoration:underline")}</p>
</td></tr></table></body></html>`;

  const text = [t.hello(ticket.userName), "", t.intro(pass).replace(/<\/?strong>/g, ""), "",
    `${t.holder}: ${ticket.userName}`, `${t.pass}: ${pass}`, `${t.code}: ${ticket.ticketID}`, `${t.dates}: ${dates}`, venue ? `${t.venue}: ${venue}` : "",
    "", `${t.howTitle}: ${t.how}`, t.keep, "", t.help, t.see, "Summer Salsa Fest",
    "", "--", t.legal(t.terms, t.privacy), `${t.terms}: ${urls.terms}`, `${t.privacy}: ${urls.privacy}`].filter(line => line !== null).join("\n");

  return { subject: t.subject(year, pass), html, text };
}
