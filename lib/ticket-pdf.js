import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import en from "@/messages/en.json";
import bg from "@/messages/bg.json";
import { legalUrls, publicSiteUrl } from "@/lib/legal-links";

// The festival pass as a PDF, built on the server from the ticket in the database (audit 4.5):
// nothing the browser sends ends up in the file. Used by /api/send-ticket (email attachment)
// and /api/tickets/pdf (download). A4 portrait, vector text and QR code, one header photo.
//
// Fonts (SIL Open Font License): Montserrat for text, the site's Bebas Neue with Cyrillic for
// display type, so Bulgarian names print correctly. Files: assets/ticket-pdf, app/fonts.

export const PDF_LOCALES = ["en", "bg"];
const CONTACT_EMAIL = "ssf.varna@gmail.com";
const ORGANISER = "ТК Маламбо ДЗЗД";

const COLORS = {
  ink: "#0f172a", text: "#1e293b", muted: "#64748b", faint: "#94a3b8", line: "#e2e8f0", dash: "#cbd5e1",
  stub: "#f8fafc", tile: "#f8fafc", pink: "#e84b8a", pinkDeep: "#d03a78", mint: "#7dd3c0", headerText: "#cbd5e1",
};
// Pass pills, as on the website (lib/passes.js): most specific match first.
const PASS_COLORS = [
  ["free", "#facc15", "#713f12", "passFree"],
  ["performers", "#7c3aed", "#ffffff", "passPerformers"],
  ["full", "#d03a78", "#ffffff", "passFull"],
];

const TEXT = {
  en: {
    eyebrow: "YOUR FESTIVAL PASS", holder: "PASS HOLDER", id: "ID", ticketId: "TICKET ID", scan: "SCAN AT CHECK-IN",
    dates: "DATES", price: "PRICE", free: "Free", venue: "VENUE", issued: "ISSUED", photo: "Photo: Salsa Magia",
    before: "BEFORE YOU ARRIVE",
    tips: [
      ["Show this QR code", "On your phone or printed, at the Info Desk at Varna Free University or at the Beach Fiesta."],
      ["Bring a valid ID", "Have a valid photo ID with you; we may ask for it at check-in."],
      ["One pass, one person", "The code is valid for a single check-in. Keep it private and do not post it online."],
    ],
    moreTitle: "SCHEDULE & DIRECTIONS", more: "Programme, Info Desk opening hours and how to get there:",
    moreNoLink: "Programme, Info Desk opening hours and directions are on our website.",
    helpTitle: "QUESTIONS?", help: "Write to us at", terms: "Name changes and refunds follow the Terms & Conditions.",
    termsLink: "Terms & Conditions", privacyLink: "Privacy Policy",
    organiser: `Organised by ${ORGANISER}`, title: "Festival pass",
  },
  bg: {
    eyebrow: "ВАШИЯТ ФЕСТИВАЛЕН ПАС", holder: "ПРИТЕЖАТЕЛ", id: "КОД", ticketId: "КОД НА ПАСА", scan: "СКАНИРА СЕ НА ВХОДА",
    dates: "ДАТИ", price: "ЦЕНА", free: "Безплатен", venue: "МЯСТО", issued: "ИЗДАДЕН", photo: "Снимка: Salsa Magia",
    before: "ПРЕДИ ДА ДОЙДЕТЕ",
    tips: [
      ["Покажете QR кода", "На телефона си или разпечатан – на инфодеска във ВСУ или на Beach Fiesta."],
      ["Носете документ", "Носете валиден документ със снимка – може да бъде поискан при регистрацията."],
      ["Един пас – един човек", "Кодът е валиден за едно регистриране. Пазете го и не го публикувайте онлайн."],
    ],
    moreTitle: "ПРОГРАМА И КАК ДА СТИГНЕТЕ", more: "Програма, работно време на инфодеска и указания:",
    moreNoLink: "Програмата, работното време на инфодеска и указанията са на нашия сайт.",
    helpTitle: "ВЪПРОСИ?", help: "Пишете ни на", terms: "Смяната на името и възстановяването на суми са според Общите условия.",
    termsLink: "Общи условия", privacyLink: "Политика за поверителност",
    organiser: `Организатор: ${ORGANISER}`, title: "Фестивален пас",
  },
};
const MESSAGES = { en, bg };

// Read once per server instance. process.cwd() is the project root locally and on Vercel;
// next.config.mjs (outputFileTracingIncludes) ships these files with the routes that use them.
let assets;
function loadAssets() {
  if (!assets) {
    const file = path => readFileSync(join(process.cwd(), path)).toString("base64");
    assets = {
      medium: file("assets/ticket-pdf/Montserrat-Medium.ttf"),
      bold: file("assets/ticket-pdf/Montserrat-Bold.ttf"),
      bebas: file("app/fonts/BebasNeueCyrillic.ttf"),
      header: `data:image/jpeg;base64,${file("assets/ticket-pdf/header.jpg")}`,
    };
  }
  return assets;
}

const passStyle = type => {
  const name = String(type || "").toLowerCase();
  const [, background, color, key] = PASS_COLORS.find(([match]) => name.includes(match)) || [null, "#fce7f3", COLORS.ink, null];
  return { background, color, key };
};

// Purchase date in festival time (Sofia), e.g. 14.03.2027.
const issuedDate = iso => {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", day: "2-digit", month: "2-digit", year: "numeric" }).format(date).replace(/\//g, ".");
};

// The live site when the configured base is not https (local development).
const siteUrl = publicSiteUrl;

export const ticketPdfFilename = ticket => `SummerSalsaFest_${ticket.festivalYear || ""}_${String(ticket.ticketID || "pass").replace(/[^A-Za-z0-9]/g, "")}.pdf`;

export function ticketPdfLocale(value) {
  return PDF_LOCALES.includes(value) ? value : "en";
}

export function renderTicketPdf(ticket, { locale = "en" } = {}) {
  if (!ticket?.ticketID || !ticket.userName) throw new Error("Ticket is missing its code or name");
  const lang = ticketPdfLocale(locale);
  const t = TEXT[lang];
  const messages = MESSAGES[lang];
  const files = loadAssets();
  const year = ticket.festivalYear || "";
  const pass = passStyle(ticket.passType);
  const passName = (pass.key && messages.Success?.[pass.key]) || String(ticket.passType || "");

  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  doc.addFileToVFS("Montserrat-Medium.ttf", files.medium);
  doc.addFont("Montserrat-Medium.ttf", "Montserrat", "normal");
  doc.addFileToVFS("Montserrat-Bold.ttf", files.bold);
  doc.addFont("Montserrat-Bold.ttf", "Montserrat", "bold");
  doc.addFileToVFS("BebasNeue.ttf", files.bebas);
  doc.addFont("BebasNeue.ttf", "Bebas", "normal");
  doc.setProperties({
    title: `Summer Salsa Fest ${year} – ${passName} – ${ticket.userName}`,
    subject: t.title, author: "Summer Salsa Fest", creator: "Summer Salsa Fest", keywords: String(ticket.ticketID),
  });
  doc.setLanguage(lang);

  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 36;

  const font = (family, style, size, color) => { doc.setFont(family, style); doc.setFontSize(size); doc.setTextColor(color); };
  const width = (text, charSpace = 0) => doc.getTextWidth(text) + charSpace * Math.max(0, [...text].length - 1);
  // Text with letter spacing and our own alignment (jsPDF's align ignores charSpace).
  const write = (text, x, y, { charSpace = 0, align = "left" } = {}) => {
    const w = width(text, charSpace);
    doc.text(text, align === "center" ? x - w / 2 : align === "right" ? x - w : x, y, charSpace ? { charSpace } : undefined);
    return w;
  };
  const label = (text, x, y, options = {}) => { font("Montserrat", "bold", 7, options.color || COLORS.muted); return write(text, x, y, { charSpace: 1.3, ...options }); };
  const opacity = value => doc.setGState(new doc.GState({ opacity: value }));
  const polygon = (points, style) => {
    const [first, ...rest] = points;
    let [px, py] = first;
    doc.lines(rest.map(([x, y]) => { const step = [x - px, y - py]; px = x; py = y; return step; }), first[0], first[1], [1, 1], style, true);
  };

  // ---------- Header: photo band with the festival name ----------
  const headerH = 215;
  doc.addImage(files.header, "JPEG", 0, 0, W, headerH, "header", "FAST");
  doc.setFillColor(COLORS.pink);
  doc.rect(M, 46, 26, 3, "F");
  font("Montserrat", "bold", 8, COLORS.mint);
  write(t.eyebrow, M, 66, { charSpace: 1.8 });
  font("Bebas", "normal", 54, "#ffffff");
  write("SUMMER SALSA", M, 116);
  const festWidth = write("FEST ", M, 162);
  doc.setTextColor(COLORS.pink);
  write(String(year), M + festWidth, 162);
  font("Montserrat", "bold", 9.5, COLORS.headerText);
  // "30 JUL – 2 AUG 2027" in English, "30.07 – 2.08.2027" in Bulgarian.
  const heroDate = messages.Index?.hero?.date || "";
  const dates = heroDate ? `${heroDate}${/\d$/.test(heroDate) && lang === "bg" ? "." : " "}${year}` : String(year);
  const city = messages.Index?.hero?.location || "";
  write([dates, city].filter(Boolean).join("  ·  ").toUpperCase(), M, 188, { charSpace: 1.2 });
  font("Montserrat", "normal", 6, COLORS.faint);
  write(t.photo, W - 14, headerH - 9, { align: "right" });

  // ---------- The pass: details, tear line, QR stub ----------
  const cardX = M, cardY = 240, cardW = W - 2 * M, cardH = 300, radius = 16;
  const stubW = 196, stubX = cardX + cardW - stubW;

  // Soft shadow.
  doc.setFillColor(COLORS.ink);
  for (let i = 1; i <= 6; i++) {
    opacity(0.022);
    doc.roundedRect(cardX - i * 0.6, cardY + i * 1.3, cardW + i * 1.2, cardH, radius + i, radius + i, "F");
  }
  opacity(1);
  doc.setFillColor("#ffffff");
  doc.roundedRect(cardX, cardY, cardW, cardH, radius, radius, "F");
  doc.setFillColor(COLORS.stub);
  doc.roundedRect(stubX, cardY, stubW, cardH, radius, radius, "F");
  doc.rect(stubX, cardY, radius + 2, cardH, "F");
  doc.setDrawColor(COLORS.line);
  doc.setLineWidth(0.8);
  doc.roundedRect(cardX, cardY, cardW, cardH, radius, radius, "S");

  // Tear line with half-circle notches in the top and bottom edges.
  doc.setDrawColor(COLORS.dash);
  doc.setLineWidth(1);
  doc.setLineDashPattern([3, 3], 0);
  doc.line(stubX, cardY + 16, stubX, cardY + cardH - 16);
  doc.setLineDashPattern([], 0);
  const notch = (cy, direction) => {
    const r = 9, steps = 18;
    const arc = Array.from({ length: steps + 1 }, (_, i) => {
      const angle = Math.PI * (i / steps);
      return [stubX - r * Math.cos(angle), cy + direction * r * Math.sin(angle)];
    });
    doc.setFillColor("#ffffff");
    polygon([[stubX - r - 0.6, cy - direction * 0.8], ...arc, [stubX + r + 0.6, cy - direction * 0.8]], "F");
    doc.setDrawColor(COLORS.line);
    doc.setLineWidth(0.8);
    for (let i = 0; i < steps; i++) doc.line(arc[i][0], arc[i][1], arc[i + 1][0], arc[i + 1][1]);
  };
  notch(cardY, 1);
  notch(cardY + cardH, -1);

  // Left: pass type, holder, code, dates, price, venue.
  const left = cardX + 30;
  const contentW = stubX - cardX - 60;
  font("Montserrat", "bold", 7.5, pass.color);
  const pillText = passName.toUpperCase();
  const pillW = width(pillText, 1.2) + 24;
  doc.setFillColor(pass.background);
  doc.roundedRect(left, cardY + 28, pillW, 20, 10, 10, "F");
  write(pillText, left + 12, cardY + 41, { charSpace: 1.2 });

  const name = String(ticket.userName).toUpperCase();
  let nameSize = 16, nameLines = doc.setFont("Bebas", "normal").setFontSize(16).splitTextToSize(name, contentW).slice(0, 3);
  for (let size = 40; size >= 16; size -= 2) {
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(name, contentW);
    if (lines.length <= (size >= 30 ? 1 : size >= 22 ? 2 : 3)) { nameSize = size; nameLines = lines; break; }
  }
  // Holder label, name and code, centred between the pill and the divider.
  const lineH = nameSize * 0.95;
  const blockH = 16 + nameSize * 0.92 + (nameLines.length - 1) * lineH + 20;
  const blockTop = cardY + 52 + Math.max(0, (186 - 52 - blockH) / 2) - 4;
  label(t.holder, left, blockTop + 8);
  font("Bebas", "normal", nameSize, COLORS.ink);
  let y = blockTop + 16 + nameSize * 0.92;
  for (const line of nameLines) { write(line, left, y, { charSpace: 0.4 }); y += lineH; }
  font("Montserrat", "bold", 8.5, COLORS.muted);
  write(`${t.id}  ${ticket.ticketID}`, left, y - lineH + 20, { charSpace: 1.6 });

  doc.setDrawColor(COLORS.line);
  doc.setLineWidth(0.8);
  doc.setLineDashPattern([2, 2.5], 0);
  doc.line(left, cardY + 186, left + contentW, cardY + 186);
  doc.setLineDashPattern([], 0);

  const colW = (contentW - 16) / 2;
  label(t.dates, left, cardY + 210);
  font("Montserrat", "bold", 10.5, COLORS.ink);
  write(dates, left, cardY + 225);
  label(t.price, left + colW + 16, cardY + 210);
  const price = Number(ticket.price);
  font("Bebas", "normal", 18, COLORS.ink);
  write(Number.isFinite(price) && price > 0 ? `${price} €` : t.free.toUpperCase(), left + colW + 16, cardY + 227);

  label(t.venue, left, cardY + 250);
  font("Montserrat", "bold", 10.5, COLORS.ink);
  write(doc.splitTextToSize(messages.Info?.venue1Title || "", contentW)[0] || "", left, cardY + 265);
  font("Montserrat", "normal", 8, COLORS.muted);
  write(doc.splitTextToSize(messages.Info?.venue1Addr || "", contentW)[0] || "", left, cardY + 278);

  // Right: QR code (vector), code, issue date.
  const stubCenter = stubX + stubW / 2;
  label(t.scan, stubCenter, cardY + 38, { align: "center" });
  const box = 148, boxX = stubCenter - box / 2, boxY = cardY + 50;
  doc.setFillColor("#ffffff");
  doc.setDrawColor(COLORS.line);
  doc.roundedRect(boxX, boxY, box, box, 12, 12, "FD");
  const qr = QRCode.create(String(ticket.ticketID), { errorCorrectionLevel: "H" });
  const size = qr.modules.size;
  const cell = (box - 24) / size;
  doc.setFillColor(COLORS.ink);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!qr.modules.get(row, col)) continue;
      let run = 1;
      while (col + run < size && qr.modules.get(row, col + run)) run++;
      // A hair of overlap keeps viewers from drawing seams between modules.
      doc.rect(boxX + 12 + col * cell, boxY + 12 + row * cell, run * cell + 0.15, cell + 0.15, "F");
      col += run - 1;
    }
  }
  label(t.ticketId, stubCenter, cardY + 224, { align: "center" });
  font("Montserrat", "bold", 17, COLORS.ink);
  write(String(ticket.ticketID), stubCenter, cardY + 245, { align: "center", charSpace: 3 });
  const issued = issuedDate(ticket.purchaseDate);
  if (issued) {
    font("Montserrat", "normal", 7, COLORS.faint);
    write(`${t.issued} ${issued}`, stubCenter, cardY + 272, { align: "center", charSpace: 0.6 });
  }

  // ---------- Before you arrive ----------
  y = 580;
  doc.setFillColor(COLORS.pink);
  doc.rect(M, y - 9, 3, 11, "F");
  font("Montserrat", "bold", 8.5, COLORS.text);
  write(t.before, M + 10, y, { charSpace: 1.6 });
  const gap = 12, tileW = (W - 2 * M - 2 * gap) / 3, tileY = y + 14, tileH = 108;
  t.tips.forEach(([title, body], index) => {
    const x = M + index * (tileW + gap);
    doc.setFillColor(COLORS.tile);
    doc.setDrawColor(COLORS.line);
    doc.setLineWidth(0.6);
    doc.roundedRect(x, tileY, tileW, tileH, 12, 12, "FD");
    doc.setFillColor(COLORS.pinkDeep);
    doc.circle(x + 25, tileY + 25, 10, "F");
    font("Montserrat", "bold", 9.5, "#ffffff");
    write(String(index + 1), x + 25, tileY + 28.5, { align: "center" });
    font("Montserrat", "bold", 9.5, COLORS.ink);
    let ty = tileY + 54;
    for (const line of doc.splitTextToSize(title, tileW - 30).slice(0, 2)) { write(line, x + 15, ty); ty += 12; }
    font("Montserrat", "normal", 7.8, COLORS.muted);
    ty += 2;
    for (const line of doc.splitTextToSize(body, tileW - 30).slice(0, 4)) { write(line, x + 15, ty); ty += 10.5; }
  });

  // ---------- More information and help ----------
  y = tileY + tileH + 32;
  const half = (W - 2 * M - 24) / 2;
  const site = siteUrl();
  label(t.moreTitle, M, y, { color: COLORS.text });
  font("Montserrat", "normal", 8, COLORS.muted);
  const moreLines = doc.splitTextToSize(site ? t.more : t.moreNoLink, half).slice(0, 2);
  moreLines.forEach((line, index) => write(line, M, y + 14 + index * 10.5));
  if (site) {
    const infoUrl = `${site}/${lang}/info`;
    font("Montserrat", "bold", 8.5, COLORS.pinkDeep);
    doc.textWithLink(infoUrl.replace(/^https:\/\//, ""), M, y + 14 + moreLines.length * 10.5 + 2, { url: infoUrl });
  }
  const rightX = M + half + 24;
  label(t.helpTitle, rightX, y, { color: COLORS.text });
  font("Montserrat", "normal", 8, COLORS.muted);
  const helpW = write(`${t.help} `, rightX, y + 14);
  font("Montserrat", "bold", 8, COLORS.pinkDeep);
  doc.textWithLink(CONTACT_EMAIL, rightX + helpW, y + 14, { url: `mailto:${CONTACT_EMAIL}` });
  font("Montserrat", "normal", 8, COLORS.muted);
  let ry = y + 27;
  for (const line of doc.splitTextToSize(t.terms, half).slice(0, 2)) { write(line, rightX, ry); ry += 10.5; }
  // The pass reaches people who never saw the checkout (forwarded by a promoter or a friend).
  const legal = legalUrls(lang);
  font("Montserrat", "bold", 8, COLORS.pinkDeep);
  doc.textWithLink(t.termsLink, rightX, ry + 2, { url: legal.terms });
  const separatorX = rightX + width(t.termsLink);
  font("Montserrat", "normal", 8, COLORS.faint);
  const separator = "  ·  ";
  write(separator, separatorX, ry + 2);
  font("Montserrat", "bold", 8, COLORS.pinkDeep);
  doc.textWithLink(t.privacyLink, separatorX + width(separator), ry + 2, { url: legal.privacy });

  // ---------- Footer ----------
  doc.setDrawColor(COLORS.line);
  doc.setLineWidth(0.6);
  doc.line(M, H - 40, W - M, H - 40);
  font("Montserrat", "normal", 7, COLORS.faint);
  write(`Summer Salsa Fest ${year}  ·  ${t.organiser}`, M, H - 25);
  if (site) write(site.replace(/^https:\/\//, ""), W - M, H - 25, { align: "right" });

  return Buffer.from(doc.output("arraybuffer"));
}
