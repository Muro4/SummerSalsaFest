// @vitest-environment node
// Audit 4.5: the pass PDF is built on the server from database fields only.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderTicketPdf, ticketPdfFilename, ticketPdfLocale } from "@/lib/ticket-pdf";
import { ticketEmail } from "@/lib/ticket-email-template";

const ticket = (extra = {}) => ({
  userName: "Maria Ivanova", ticketID: "K7M2QX", passType: "Full Pass", price: 150, festivalYear: 2027,
  purchaseDate: "2027-03-14T10:30:00.000Z", status: "active", ...extra,
});
const text = buffer => buffer.toString("latin1");
// PDF_PREVIEW_DIR=<folder> writes the samples there, to look at them.
const preview = (name, buffer) => { if (process.env.PDF_PREVIEW_DIR) writeFileSync(join(process.env.PDF_PREVIEW_DIR, name), buffer); };

describe("ticket PDF", () => {
  it("renders a one-page A4 PDF with the pass details", () => {
    const pdf = renderTicketPdf(ticket());
    preview("en-full.pdf", pdf);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const raw = text(pdf);
    expect(raw.match(/\/Type \/Page\b/g)).toHaveLength(1);
    expect(raw).toMatch(/\/MediaBox \[0 0 595\.2\d* 841\.8\d*\]/);
    // Fonts are embedded, and the whole file stays small enough to email.
    expect(raw).toContain("Montserrat");
    expect(pdf.length).toBeLessThan(900_000);
  });

  it("prints Bulgarian names and texts with embedded Cyrillic fonts", () => {
    const pdf = renderTicketPdf(ticket({ userName: "Мария Иванова-Петрова", passType: "Performers Pass", price: 90 }), { locale: "bg" });
    preview("bg-performers.pdf", pdf);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(text(pdf)).toContain("/Lang (bg)");
  });

  it("fits very long names and free passes", () => {
    const long = "Alexandra Konstantinova Papadopoulou-Vasileva de la Cruz Montenegro";
    const pdf = renderTicketPdf(ticket({ userName: long, passType: "Free Full Pass", price: 0 }));
    preview("en-free-long.pdf", pdf);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("refuses a ticket without its code or name", () => {
    expect(() => renderTicketPdf(ticket({ ticketID: "" }))).toThrow();
    expect(() => renderTicketPdf(ticket({ userName: "" }))).toThrow();
  });

  it("names files from the code only and accepts known languages", () => {
    expect(ticketPdfFilename(ticket({ ticketID: "K7/M2\"QX" }))).toBe("SummerSalsaFest_2027_K7M2QX.pdf");
    expect(ticketPdfLocale("bg")).toBe("bg");
    expect(ticketPdfLocale("de")).toBe("en");
    expect(ticketPdfLocale(undefined)).toBe("en");
  });
});

describe("ticket email", () => {
  it("escapes the stored name and writes both languages", () => {
    const english = ticketEmail(ticket({ userName: "<img src=x onerror=alert(1)>" }), "en");
    expect(english.html).not.toContain("<img src=x");
    expect(english.html).toContain("&lt;img src=x");
    expect(english.subject).toBe("Your Summer Salsa Fest 2027 pass – Full Pass");
    expect(english.text).toContain("K7M2QX");
    const bulgarian = ticketEmail(ticket({ userName: "Мария Иванова" }), "bg");
    preview("email-bg.html", Buffer.from(bulgarian.html));
    preview("email-en.html", Buffer.from(ticketEmail(ticket(), "en").html));
    expect(bulgarian.subject).toContain("Вашият пас за Summer Salsa Fest 2027");
    expect(bulgarian.html).toContain('lang="bg"');
    expect(ticketEmail(ticket(), "xx").subject).toContain("Your Summer Salsa Fest");
  });
});
