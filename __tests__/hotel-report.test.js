// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import english from "@/messages/en.json";
import bulgarian from "@/messages/bg.json";
import { exportFileName, hotelPrintHtml, hotelReport, hotelSheet, hotelWorkbook, roomMatches } from "@/lib/hotel-report";
import { columnName, zip } from "@/lib/xlsx";

const t = createTranslator({ locale: "en", messages: english, namespace: "RoomSystem" });
const now = 1_000_000;
const rooms = [
  { id: "r10", hotelId: "Detelina", roomNumber: "10", capacity: 2, board: "breakfast", pricePerPersonPerNight: 60, promoterRate: 75, occupants: [], locks: [], isBlocked: true },
  { id: "r9", hotelId: "Detelina", roomNumber: "9", capacity: 3, pricePerPersonPerNight: 50, promoterRate: 75,
    occupants: [{ id: "t1", ticketId: "t1", days: 4 }, { id: "legacy", name: "OLD GUEST" }],
    locks: [{ ownerId: "amb", draftId: "d1", name: "HELD <B>", expiresAt: now + 60_000 }] },
  { id: "k1", hotelId: "Kabakum", roomNumber: "1", capacity: 1, pricePerPersonPerNight: 40, occupants: [], locks: [] },
];
const tickets = [{ id: "t1", ticketID: "ABC123", userName: "АННА ИВАНОВА", passType: "Full Pass", promoterId: "amb" }];
const users = [{ id: "amb", promoterDisplayName: "Maria & Co" }];
const report = hotelReport({ hotelId: "Detelina", rooms, now, tickets, users, financials: { Detelina: { adjustments: -20, promoterRate: 75 } }, deposits: { Detelina: 100 } });
const decode = bytes => new TextDecoder().decode(bytes);

describe("hotel report model", () => {
  it("orders rooms numerically and resolves guests, promoters and nights", () => {
    expect(report.rooms.map(room => room.roomNumber)).toEqual(["9", "10"]);
    const [nine, ten] = report.rooms;
    expect(nine.guests.map(guest => [guest.kind, guest.name, guest.code, guest.promoter, guest.nights])).toEqual([
      ["occupied", "АННА ИВАНОВА", "ABC123", "Maria & Co", 4],
      ["occupied", "OLD GUEST", "legacy", "", 3],
      ["held", "HELD <B>", "", "", 3],
    ]);
    expect(nine).toMatchObject({ vacant: 0, rate: 50, total: 350 });
    expect(ten).toMatchObject({ vacant: 2, isBlocked: true, board: "breakfast", total: 0 });
  });
  it("totals confirmed stays only and keeps the promoter price out of the figures", () => {
    expect(report.summary).toMatchObject({ guests: 2, held: 1, beds: 5, free: 0, total: 350, remaining: 230 });
    expect(JSON.stringify(report.rooms.map(({ source, ...room }) => room))).not.toContain("75");
  });
  it("filters by room, guest, ticket code and availability", () => {
    const [nine, ten] = report.rooms;
    expect(roomMatches(nine, "abc1")).toBe(true);
    expect(roomMatches(nine, "анна")).toBe(true);
    expect(roomMatches(ten, "анна")).toBe(false);
    expect(roomMatches(ten, "", "blocked")).toBe(true);
    expect(roomMatches(ten, "", "available")).toBe(false);
    expect(roomMatches(nine, "", "full")).toBe(true);
  });
});

describe("locked rooms and guests without a pass", () => {
  const locked = { id: "r1", hotelId: "Detelina", roomNumber: "1", capacity: 2, pricePerPersonPerNight: 60, isBlocked: true, allowedPromoterIds: ["amb", "gone"],
    occupants: [{ id: "guest_1", guestId: "guest_1", roomOnly: true, name: "ELENA", days: 2 }], locks: [] };
  const model = hotelReport({ hotelId: "Detelina", rooms: [locked], now, tickets, users });
  const [room] = model.rooms;

  it("names the promoters a locked room is reserved for", () => {
    expect(room.allowedPromoters).toEqual(["Maria & Co", "gone"]);
    expect(hotelReport({ hotelId: "Detelina", rooms: [{ ...locked, isBlocked: false }], now }).rooms[0].allowedPromoters).toEqual([]);
  });
  it("counts a guest without a pass in the hotel cost and the export", () => {
    expect(room.guests[0]).toMatchObject({ kind: "occupied", name: "ELENA", roomOnly: true, nights: 2, key: "guest_1" });
    expect(room.guests[0].ticket).toBeUndefined();
    expect(room.total).toBe(120);
    expect(model.summary.guests).toBe(1);
    const sheet = hotelSheet(model, t, "5 Dec 2026");
    const body = sheet.rows.slice(sheet.headerRow).map(row => row.map(cell => cell?.value));
    expect(body[0].slice(4, 10)).toEqual(["ELENA", "Confirmed", "", "No pass", "", 2]);
  });
});

describe("hotel files", () => {
  it("lays out one row per bed with the room cells merged", () => {
    const sheet = hotelSheet(report, t, "5 Dec 2026");
    const header = sheet.rows[sheet.headerRow - 1].map(cell => cell.value);
    expect(header).toEqual(["No.", "Room", "Room type", "Board / Meals", "Guest", "Status", "Ticket ID", "Pass type", "Responsible promoter", "Nights", "Hotel rate / night (€)", "Room total (€)"]);
    const body = sheet.rows.slice(sheet.headerRow).map(row => row.map(cell => cell?.value));
    expect(body).toHaveLength(5);
    expect(body[0]).toEqual([1, "9", "Triple · 3 beds", "None", "АННА ИВАНОВА", "Confirmed", "ABC123", "Full Pass", "Maria & Co", 4, 50, 350]);
    expect(body[2].slice(4, 6)).toEqual(["HELD <B>", "Held"]);
    expect(body[3].slice(0, 6)).toEqual([2, "10", "Double · 2 beds", "Breakfast", "", "Blocked"]);
    const first = sheet.headerRow + 1;
    expect(sheet.merges).toContain(`A${first}:A${first + 2}`);
    expect(sheet.merges).toContain(`L${first + 3}:L${first + 4}`);
    expect(sheet.rows.flat().some(cell => cell?.value === 75)).toBe(false);
  });
  it("writes a valid xlsx package with escaped, Unicode content and print titles", () => {
    const bytes = hotelWorkbook([report], t, "5 Dec 2026");
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const text = decode(bytes);
    for (const part of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]) expect(text).toContain(part);
    expect(text).toContain('<sheet name="Detelina" sheetId="1" r:id="rId1"/>');
    expect(text).toContain("'Detelina'!$11:$11");
    expect(text).toContain("АННА ИВАНОВА");
    expect(text).toContain("HELD &lt;B&gt;");
    expect(text).toContain("Maria &amp; Co");
    expect(text).toContain('orientation="landscape"');
    const end = new DataView(bytes.buffer, bytes.length - 22);
    expect(end.getUint32(0, true)).toBe(0x06054b50);
    expect(end.getUint16(10, true)).toBe(6);
  });
  it("names files after the hotel and date", () => {
    const date = new Date("2026-12-05T10:00:00Z");
    expect(exportFileName(["Toro Negro"], t, date)).toBe("SSF-Toro-Negro-2026-12-05.xlsx");
    expect(exportFileName(["ВСУ"], createTranslator({ locale: "bg", messages: bulgarian, namespace: "RoomSystem" }), date)).toBe("SSF-ВСУ-2026-12-05.xlsx");
  });
  it("prints the same table with escaped text and a page per hotel", () => {
    const kabakum = hotelReport({ hotelId: "Kabakum", rooms, now });
    const html = hotelPrintHtml([report, kabakum], t, "5 Dec 2026");
    expect(html).toContain("Detelina · Room allocations");
    expect(html).toContain('rowspan="3"');
    expect(html).toContain("HELD &lt;B&gt;");
    expect(html).not.toContain("<B>");
    expect(html.match(/<section>/g)).toHaveLength(2);
    expect(html).toContain("break-before: page");
    expect(html).toContain("€230.00");
  });
  it("encodes spreadsheet column names and ZIP entries", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
    const archive = zip([{ name: "a.txt", data: new TextEncoder().encode("hello") }]);
    // Known CRC-32 of "hello".
    expect(new DataView(archive.buffer).getUint32(14, true)).toBe(0x3610a686);
  });
});
