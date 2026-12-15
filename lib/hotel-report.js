import { BGN_PER_EUR, BOARD_OPTIONS } from "./constants";
import { STAY_NIGHTS, byRoomNumber, hotelRate, roomState, roomType } from "./rooms";
import { hotelSettings, hotelSummary, roomCost } from "./hotel-financials";
import { STYLES, columnName, workbook } from "./xlsx";

// One hotel as admins see it in the Rooms tab. The tab, the Excel file and the printout all
// read this model, so the files always contain what the tab shows. Promoter prices are not
// part of it: the files go to the hotel, which only sees its own rates.

import { euro } from "./passes";

export { euro };
export const bgn = value => (value * BGN_PER_EUR).toFixed(2);

export function hotelReport({ hotelId, rooms, now, tickets = [], users = [], financials = {}, deposits = {} }) {
  const settings = hotelSettings(hotelId, financials, deposits, rooms);
  const states = rooms.filter(room => room.hotelId === hotelId).map(room => ({ ...room, ...roomState(room, now) })).sort(byRoomNumber);
  const ticketFor = occupant => tickets.find(ticket => ticket.id === (occupant.ticketId || occupant.id) || ticket.ticketID === occupant.id);
  const promoterFor = (ticket, occupant) => {
    const user = users.find(candidate => candidate.id === (ticket?.promoterId || occupant.promoterId || ticket?.userId));
    return user?.promoterDisplayName || user?.displayName || ticket?.promoterName || occupant.promoterName || "";
  };
  const promoterName = id => {
    const user = users.find(candidate => candidate.id === id);
    return user?.promoterDisplayName || user?.displayName || user?.email || id;
  };

  return {
    hotelId,
    settings,
    summary: hotelSummary(states, settings),
    rooms: states.map((room, index) => ({
      id: room.id,
      index: index + 1,
      roomNumber: String(room.roomNumber ?? ""),
      type: roomType(room),
      capacity: room.capacity,
      board: BOARD_OPTIONS.includes(room.board) ? room.board : "none",
      isBlocked: !!room.isBlocked,
      // Promoters who may still book this locked room.
      allowedPromoterIds: room.isBlocked && Array.isArray(room.allowedPromoterIds) ? room.allowedPromoterIds : [],
      allowedPromoters: room.isBlocked && Array.isArray(room.allowedPromoterIds) ? room.allowedPromoterIds.map(promoterName) : [],
      used: room.used,
      vacant: Math.max(0, room.capacity - room.used),
      rate: hotelRate(room),
      total: roomCost(room),
      source: room,
      guests: [
        ...room.occupants.map((occupant, position) => {
          // A guest added without a pass has no ticket to look up.
          const roomOnly = occupant.roomOnly === true;
          const ticket = roomOnly ? undefined : ticketFor(occupant);
          return {
            kind: "occupied", key: occupant.guestId || occupant.ticketId || occupant.id || `occupant-${position}`, roomOnly,
            name: ticket?.userName || occupant.name || "",
            code: roomOnly ? "" : ticket?.ticketID || occupant.ticketID || String(occupant.id ?? ""),
            passType: ticket?.passType || occupant.passType || "",
            promoter: promoterFor(ticket, occupant),
            nights: occupant.days || STAY_NIGHTS,
            ticket, occupant,
          };
        }),
        ...room.locks.map((lock, position) => ({
          kind: "held", key: `held-${lock.ownerId}-${lock.draftId}-${position}`,
          name: lock.name || "", code: "", passType: "", promoter: "",
          nights: lock.days || STAY_NIGHTS, expiresAt: lock.expiresAt,
        })),
      ],
    })),
  };
}

export function roomMatches(room, query = "", availability = "all") {
  const fits = availability === "all"
    || (availability === "blocked" && room.isBlocked)
    || (availability === "full" && room.used >= room.capacity)
    || (availability === "available" && !room.isBlocked && room.vacant > 0);
  const text = [room.roomNumber, ...room.guests.flatMap(guest => [guest.name, guest.code])].join(" ").toLowerCase();
  return fits && text.includes(query.trim().toLowerCase());
}

// --- Table shared by the Excel file and the printout: one row per bed ---

const COLUMNS = [
  { key: "index", label: "roomIndex", width: 6, room: true, kind: "number" },
  { key: "room", label: "room", width: 12, room: true, kind: "strong" },
  { key: "type", label: "roomType", width: 14, room: true },
  { key: "board", label: "boardLabel", width: 14, room: true },
  { key: "guest", label: "guest", width: 30 },
  { key: "status", label: "status", width: 12 },
  { key: "ticket", label: "ticketId", width: 12 },
  { key: "pass", label: "passType", width: 16 },
  { key: "promoter", label: "promoter", width: 24 },
  { key: "nights", label: "days", width: 8, kind: "number" },
  { key: "rate", label: "hotelRatePerNight", width: 14, room: true, kind: "money" },
  { key: "total", label: "roomTotal", width: 14, room: true, kind: "money" },
];

function bedRows(room, t) {
  const guests = room.guests.map(guest => ({
    guest: guest.name || t("unnamed"),
    status: t(guest.kind),
    ticket: guest.code,
    pass: guest.roomOnly ? t("roomOnly") : guest.passType,
    promoter: guest.promoter,
    nights: guest.nights,
    vacant: false,
  }));
  const vacant = Array.from({ length: room.vacant }, () => ({ guest: "", status: t(room.isBlocked ? "blocked" : "vacantBed"), ticket: "", pass: "", promoter: "", nights: "", vacant: true }));
  const rows = [...guests, ...vacant];
  // A room with an invalid capacity still gets one line, so it never disappears from the file.
  return rows.length ? rows : [{ guest: "", status: t(room.isBlocked ? "blocked" : "vacantBed"), vacant: true }];
}

function roomCells(room, t) {
  return {
    index: room.index,
    room: room.roomNumber,
    type: `${t(`types.${room.type}`)} · ${t("bedCount", { count: room.capacity })}`,
    board: t(`board.${room.board}`),
    rate: room.rate,
    total: room.total,
  };
}

function summaryLines(report, t) {
  const { summary, settings } = report;
  return [
    { label: t("confirmedGuests"), value: summary.held ? `${summary.guests} (${t("heldCount", { count: summary.held })})` : summary.guests },
    { label: t("freeBeds"), value: t("freeOfBeds", { free: summary.free, beds: summary.beds }) },
    { label: t("roomTotals"), money: summary.total },
    { label: t("adjustmentsShort"), money: settings.adjustments },
    { label: t("depositPaid"), money: settings.deposit, bgn: true },
    { label: t("remainingOwed"), money: summary.remaining, bgn: true, owed: true },
  ];
}

export const hotelLabel = (hotelId, t) => hotelId === "ВСУ" ? t("vfu") : hotelId;

export function hotelSheet(report, t, generatedAt) {
  const name = hotelLabel(report.hotelId, t);
  const rows = [
    [{ value: t("exportTitle", { hotel: name }), style: STYLES.title }],
    [{ value: t("generatedOn", { date: generatedAt }), style: STYLES.muted }],
    [],
  ];
  const merges = [];
  for (const line of summaryLines(report, t)) {
    rows.push([
      { value: line.label, style: STYLES.label }, null, null, null,
      line.money !== undefined ? { value: line.money, style: line.owed ? STYLES.owed : STYLES.moneyPlain } : { value: line.value, style: STYLES.plain },
      line.bgn ? { value: line.money * BGN_PER_EUR, style: STYLES.bgn } : null,
    ]);
    merges.push(`A${rows.length}:D${rows.length}`);
  }
  rows.push([]);
  rows.push(COLUMNS.map(column => ({ value: t(column.label), style: STYLES.header })));
  const headerRow = rows.length;

  for (const room of report.rooms) {
    const shared = roomCells(room, t);
    const beds = bedRows(room, t);
    const first = rows.length + 1;
    beds.forEach((bed, position) => {
      rows.push(COLUMNS.map(column => {
        if (column.room) {
          if (position > 0) return { value: "", style: STYLES.text };
          const style = column.kind === "money" ? STYLES.money : column.kind === "number" ? STYLES.number : column.kind === "strong" ? STYLES.strong : STYLES.text;
          return { value: shared[column.key], style };
        }
        const style = bed.vacant ? STYLES.faint : column.kind === "number" ? STYLES.number : STYLES.text;
        return { value: bed[column.key] ?? "", style };
      }));
    });
    if (beds.length > 1) {
      COLUMNS.forEach((column, index) => {
        if (column.room) merges.push(`${columnName(index)}${first}:${columnName(index)}${first + beds.length - 1}`);
      });
    }
  }
  if (!report.rooms.length) rows.push([{ value: t("noHotelRooms"), style: STYLES.muted }]);

  return { name, widths: COLUMNS.map(column => column.width), rows, merges, headerRow };
}

export const hotelWorkbook = (reports, t, generatedAt) => workbook(reports.map(report => hotelSheet(report, t, generatedAt)));

export function exportFileName(hotelIds, t, date = new Date()) {
  const stamp = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, "0")).join("-");
  const label = hotelIds.length === 1 ? hotelLabel(hotelIds[0], t) : t("allHotels");
  return `SSF-${label.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}-${stamp}.xlsx`;
}

// --- Printable document (paper or "Save as PDF" from the browser's print dialog) ---

const html = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

export function hotelPrintHtml(reports, t, generatedAt, locale = "en") {
  const sections = reports.map(report => {
    const name = hotelLabel(report.hotelId, t);
    const summary = summaryLines(report, t).map(line => `
      <div class="stat${line.owed ? " owed" : ""}"><dt>${html(line.label)}</dt><dd>${html(line.money !== undefined ? euro(line.money) : line.value)}${line.bgn ? `<small>${html(bgn(line.money))} ${html(t("bgn"))}</small>` : ""}</dd></div>`).join("");
    const body = report.rooms.map(room => {
      const shared = roomCells(room, t);
      const beds = bedRows(room, t);
      const span = beds.length > 1 ? ` rowspan="${beds.length}"` : "";
      const rows = beds.map((bed, position) => `<tr class="${bed.vacant ? "vacant" : ""}">${COLUMNS.map(column => {
        if (column.room) {
          if (position > 0) return "";
          const value = column.kind === "money" ? euro(shared[column.key]) : shared[column.key];
          return `<td${span} class="${column.kind || ""}">${html(value)}</td>`;
        }
        return `<td class="bed ${column.kind || ""}">${html(bed[column.key])}</td>`;
      }).join("")}</tr>`).join("");
      return `<tbody>${rows}</tbody>`;
    }).join("");
    return `
    <section>
      <header><h1>${html(t("exportTitle", { hotel: name }))}</h1><p>${html(t("generatedOn", { date: generatedAt }))}</p></header>
      <dl>${summary}</dl>
      ${report.rooms.length ? `<table><thead><tr>${COLUMNS.map(column => `<th class="${column.kind || ""}">${html(t(column.label))}</th>`).join("")}</tr></thead>${body}</table>` : `<p class="empty">${html(t("noHotelRooms"))}</p>`}
    </section>`;
  }).join("");

  return `<!DOCTYPE html>
<html lang="${html(locale)}"><head><meta charset="utf-8"><title>${html(reports.length === 1 ? t("exportTitle", { hotel: hotelLabel(reports[0].hotelId, t) }) : t("allHotels"))}</title>
<style>
@page { size: A4 landscape; margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 12px/16px Arial, "Helvetica Neue", Helvetica, sans-serif; color: #1e293b; }
section + section { break-before: page; }
header { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; border-bottom: 2px solid #e84b8a; padding-bottom: 8px; margin-bottom: 16px; }
h1 { margin: 0; font-size: 24px; line-height: 32px; }
header p { margin: 0; color: #64748b; }
dl { display: flex; flex-wrap: wrap; gap: 8px 32px; margin: 0 0 16px; }
.stat dt { color: #64748b; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; }
.stat dd { margin: 0; font-size: 16px; line-height: 24px; font-weight: bold; }
.stat dd small { display: block; font-size: 10px; line-height: 12px; font-weight: normal; color: #64748b; }
.stat.owed dd { color: #e84b8a; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tbody { break-inside: avoid; }
th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: #475569; background: #fdf2f8; border: 1px solid #e5e7eb; padding: 4px 8px; }
td { border: 1px solid #e5e7eb; padding: 4px 8px; vertical-align: top; }
td.strong { font-weight: bold; font-size: 14px; }
td.money, th.money { text-align: right; white-space: nowrap; }
td.number, th.number { text-align: center; }
tr.vacant td.bed { color: #94a3b8; }
.empty { color: #64748b; }
</style></head><body>${sections}</body></html>`;
}
