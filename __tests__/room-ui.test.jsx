import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import english from "@/messages/en.json";
import bulgarian from "@/messages/bg.json";
import { getPriceAtDate } from "@/lib/pricing";

const state = vi.hoisted(() => ({ rooms: [], now: 1000000, financials: {}, deposits: {}, request: vi.fn(), popup: vi.fn() }));
vi.mock("@/lib/useRooms", () => ({ default: () => ({ rooms: state.rooms, now: state.now, loading: false, error: false, retry: vi.fn() }) }));
vi.mock("@/lib/firebase", () => ({ auth: { currentUser: { uid: "amb-a", getIdToken: async () => "token" } }, db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...parts) => parts.join("/"),
  onSnapshot: (ref, callback) => { callback({ data: () => ref.endsWith("hotel_financials") ? state.financials : state.deposits }); return () => {}; },
}));
vi.mock("@/lib/room-client", () => ({ roomRequest: state.request, roomError: (_t, error) => error.message }));
vi.mock("@/components/PopupProvider", () => ({ usePopup: () => ({ showPopup: state.popup }) }));

import DraftTab from "@/components/promoter/DraftTab";
import RoomsTab from "@/components/admin/RoomsTab";

const row = { id: "draft-a", name: "ANNA IVANOVA", email: "", type: "Full Pass", accommodation: "None" };
const room = { id: "room-a", roomNumber: "101", hotelId: "Detelina", roomType: "double", board: "breakfast", capacity: 2, pricePerPersonPerNight: 60, occupants: [], locks: [] };
function Roster({ initial = [row], submit = vi.fn(), canBook }) {
  const [rows, save] = useState(initial);
  return <DraftTab groupRows={rows} saveRoster={save} submitGroupToCart={submit} canBook={canBook} />;
}
const wrap = (children, messages = english, locale = "en") => <NextIntlClientProvider locale={locale} messages={messages}>{children}</NextIntlClientProvider>;
const openRoomPicker = () => fireEvent.change(within(screen.getByRole("table")).getByLabelText("Accommodation"), { target: { value: "Detelina" } });

beforeEach(() => {
  state.rooms = [structuredClone(room)];
  state.now = 1000000;
  state.financials = { Detelina: { defaultRate: 65, adjustments: 20 } };
  state.deposits = { Detelina: 100 };
  state.request.mockReset().mockResolvedValue({ success: true });
  state.popup.mockReset();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("compact draft table and room modal", () => {
  // Desktop table and mobile cards both render in jsdom; assert against the table.
  const table = () => within(screen.getByRole("table"));
  const withEmail = { ...row, email: "anna@example.com" };

  it("keeps email, stay cost and commission in one row with no gender or inline rooms", () => {
    render(wrap(<Roster />));
    const attendeeRow = within(table().getAllByRole("row")[1]);
    expect(attendeeRow.getByRole("textbox", { name: "Attendee email" })).toBeTruthy();
    expect(attendeeRow.getByText("€10.00")).toBeTruthy();
    expect(attendeeRow.getByText("—")).toBeTruthy();
    expect(screen.queryByLabelText(/Gender/)).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Room 101")).toBeNull();
    fireEvent.click(attendeeRow.getByRole("button", { name: "Full Pass" }));
    fireEvent.click(attendeeRow.getByRole("button", { name: "Performers Pass" }));
    expect(attendeeRow.getByText("€5.00")).toBeTruthy();
  });
  it("opens only the selected hotel's available rooms, then shows the room and its cost on the same row", async () => {
    state.rooms.push({ ...room, id: "elsewhere", hotelId: "Kabakum", roomNumber: "202" }, { ...room, id: "full", roomNumber: "303", capacity: 1, occupants: [{ id: "occupied", name: "Other Guest" }] });
    state.request.mockResolvedValue({ roomId: "room-a", accommodation: "Detelina", expiresAt: state.now + 600000 });
    render(wrap(<Roster />));
    openRoomPicker();
    const modal = screen.getByRole("dialog", { name: "Rooms · Detelina" });
    expect(within(modal).getByText("Room 101")).toBeTruthy();
    expect(within(modal).queryByText("Room 202")).toBeNull();
    expect(within(modal).queryByText("Room 303")).toBeNull();
    fireEvent.click(within(modal).getByRole("button", { name: "Assign bed" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(state.request).toHaveBeenCalledWith("/api/rooms/lock", { action: "lock", roomId: "room-a", draftId: "draft-a", name: row.name });
  });
  it("places the hotel select and assigned room in one cell and adds the stay to the totals", () => {
    state.rooms[0].locks = [{ draftId: "draft-a", ownerId: "amb-a", name: row.name, expiresAt: state.now + 600000 }];
    render(wrap(<Roster initial={[{ ...withEmail, roomId: "room-a", accommodation: "Detelina" }]} />));
    const roomButton = table().getByRole("button", { name: "Room 101 10:00" });
    expect(roomButton.closest("td")).toBe(table().getByLabelText("Accommodation").closest("td"));
    const attendeeRow = within(roomButton.closest("tr"));
    expect(attendeeRow.getByText("€180.00")).toBeTruthy();
    const stayTotal = screen.getAllByText("Accommodation").find(node => node.tagName === "DT");
    expect(stayTotal.nextElementSibling.textContent).toBe("€180.00");
    expect(screen.getByText("Amount Owed").nextElementSibling.textContent).toBe(`€${(getPriceAtDate("Full Pass") + 180 - 10).toFixed(2)}`);
  });
  it("preserves the existing hold when cancelling a different hotel's picker", () => {
    render(wrap(<Roster initial={[{ ...row, roomId: "room-a", accommodation: "Detelina" }]} />));
    fireEvent.change(table().getByLabelText("Accommodation"), { target: { value: "Kabakum" } });
    expect(screen.getByRole("dialog", { name: "Rooms · Kabakum" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(table().getByLabelText("Accommodation").value).toBe("Detelina");
    expect(state.request).not.toHaveBeenCalled();
  });
  it("retains the modal and original assignment when the last bed is taken", async () => {
    state.request.mockRejectedValue(new Error("roomFull"));
    render(wrap(<Roster />));
    openRoomPicker();
    fireEvent.click(screen.getByRole("button", { name: "Assign bed" }));
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe("roomFull"));
    expect(table().getByLabelText("Accommodation").value).toBe("None");
  });
  it("keeps a draft row when immediate unlock fails", async () => {
    state.request.mockRejectedValue(new Error("Network unavailable"));
    render(wrap(<Roster initial={[{ ...row, roomId: "room-a", accommodation: "Detelina" }]} />));
    fireEvent.click(table().getByRole("button", { name: "Remove ANNA IVANOVA" }));
    await state.popup.mock.calls[0][0].onConfirm();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Network unavailable"));
    expect(table().getByDisplayValue("ANNA IVANOVA")).toBeTruthy();
  });
  it("requires a valid email before registration", () => {
    render(wrap(<Roster />));
    const register = screen.getByRole("button", { name: "Submit & Activate" });
    const email = table().getByLabelText("Attendee email");
    expect(email.required).toBe(true);
    expect(register.disabled).toBe(true);
    expect(table().getByText("Required")).toBeTruthy();
    expect(screen.getByText("Every attendee needs a valid name and email before you can submit.")).toBeTruthy();
    fireEvent.change(email, { target: { value: "invalid@" } });
    expect(register.disabled).toBe(true);
    expect(table().getByText("Enter a valid email address.")).toBeTruthy();
    fireEvent.change(email, { target: { value: "anna@example.com" } });
    expect(register.disabled).toBe(false);
    expect(screen.queryByText("Every attendee needs a valid name and email before you can submit.")).toBeNull();
  });
  it("does not flag the email of a new, still-empty row", () => {
    render(wrap(<Roster initial={[{ ...row, name: "" }]} />));
    expect(table().queryByText("Required")).toBeNull();
  });
  it("keeps other countdowns when one attendee's hold expires", () => {
    state.rooms[0].locks = [
      { draftId: "draft-a", ownerId: "amb-a", name: row.name, expiresAt: state.now - 1 },
      { draftId: "draft-b", ownerId: "amb-a", name: "MARIA PETROVA", expiresAt: state.now + 120000 },
    ];
    render(wrap(<Roster initial={[{ ...withEmail, roomId: "room-a", accommodation: "Detelina" }, { ...withEmail, id: "draft-b", name: "MARIA PETROVA", roomId: "room-a", accommodation: "Detelina" }]} />));
    expect(table().getByRole("button", { name: /Room 101 2:00/ })).toBeTruthy();
    expect(table().getByRole("button", { name: /Room 101 Expired/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit & Activate" }).disabled).toBe(true);
  });
  it("releases holds when the draft view closes", async () => {
    const { unmount } = render(wrap(<Roster initial={[{ ...row, roomId: "room-a" }]} />));
    await Promise.resolve();
    unmount();
    expect(fetch).toHaveBeenCalledWith("/api/rooms/lock", expect.objectContaining({ keepalive: true, body: JSON.stringify({ action: "unlock", draftIds: ["draft-a"] }) }));
  });
  it("charges and shows the promoter price, not the hotel rate", () => {
    state.rooms[0] = { ...room, promoterRate: 70, locks: [{ draftId: "draft-a", ownerId: "amb-a", name: row.name, expiresAt: state.now + 600000 }] };
    render(wrap(<Roster initial={[{ ...withEmail, roomId: "room-a", accommodation: "Detelina" }]} />));
    expect(within(table().getByRole("button", { name: "Room 101 10:00" }).closest("tr")).getByText("€210.00")).toBeTruthy();
    expect(screen.getAllByText("Accommodation").find(node => node.tagName === "DT").nextElementSibling.textContent).toBe("€210.00");
    fireEvent.click(table().getByRole("button", { name: "Room 101 10:00" }));
    const modal = within(screen.getByRole("dialog", { name: "Rooms · Detelina" }));
    expect(modal.getByText("€210.00")).toBeTruthy();
    expect(modal.queryByText("€180.00")).toBeNull();
    expect(modal.getByRole("button", { name: "Renew hold" })).toBeTruthy();
    expect(modal.getByText(/Your hold 10:00/)).toBeTruthy();
  });
  it("lists roommates and hides blocked rooms in the picker", () => {
    state.rooms[0].occupants = [{ id: "guest", ticketId: "guest", name: "OTHER GUEST" }];
    state.rooms.push({ ...room, id: "blocked", roomNumber: "102", isBlocked: true });
    render(wrap(<Roster />));
    openRoomPicker();
    const modal = within(screen.getByRole("dialog"));
    expect(modal.getByText("With OTHER GUEST")).toBeTruthy();
    expect(modal.queryByText("Room 102")).toBeNull();
  });
  it("shows a locked room only to the promoters it is reserved for", () => {
    state.rooms.push({ ...room, id: "mine", roomNumber: "104", isBlocked: true, allowedPromoterIds: ["amb-a"] }, { ...room, id: "theirs", roomNumber: "105", isBlocked: true, allowedPromoterIds: ["amb-b"] });
    render(wrap(<Roster />));
    openRoomPicker();
    const modal = within(screen.getByRole("dialog"));
    const mine = modal.getByText("Room 104").closest("li");
    expect(within(mine).getByText("Reserved for you")).toBeTruthy();
    expect(within(mine).getByText("2 / 2 beds available")).toBeTruthy();
    expect(modal.queryByText("Room 105")).toBeNull();
    expect(within(modal.getByText("Room 101").closest("li")).queryByText("Reserved for you")).toBeNull();
  });
  it("renders the Bulgarian table and modal", () => {
    render(wrap(<Roster />, bulgarian, "bg"));
    expect(screen.getByRole("columnheader", { name: "Имейл на участника" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Цена нощувка" })).toBeTruthy();
    fireEvent.change(table().getByLabelText(bulgarian.DraftTab.thAccomm), { target: { value: "Detelina" } });
    expect(screen.getByRole("dialog", { name: "Стаи · Detelina" })).toBeTruthy();
  });
  it("has no accommodation for a promoter without access, and releases beds held before access was removed", async () => {
    const held = { ...row, id: "draft-b", roomId: "room-a", accommodation: "Detelina" };
    render(wrap(<Roster initial={[row, held]} canBook={false} />));
    expect(screen.queryByRole("columnheader", { name: "Accommodation" })).toBeNull();
    expect(screen.queryByLabelText("Accommodation")).toBeNull();
    expect(screen.queryByText(english.DraftTab.sumAccommodation)).toBeNull();
    expect(screen.queryByText(/accommodation|stay cost/i)).toBeNull();
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("/api/rooms/lock", { action: "unlock", draftIds: ["draft-b"] }));
  });
});

describe("hotel rooms admin", () => {
  const ticketA = { id: "ticket-a", ticketID: "ABC123", userName: "ANNA IVANOVA", passType: "Full Pass", status: "active", roomId: "room-a", promoterId: "amb-a" };
  const users = [{ id: "amb-a", promoterDisplayName: "Maria" }];
  const openHotel = name => fireEvent.click(screen.getByRole("tab", { name }));
  const panel = () => within(screen.getByRole("tabpanel"));

  it("shows one tab per hotel and one hotel table at a time", () => {
    state.rooms = [];
    render(wrap(<RoomsTab />));
    expect(screen.getAllByRole("tab").map(tab => tab.getAttribute("aria-selected"))).toEqual(["true", "false", "false", "false"]);
    expect(screen.getAllByRole("table")).toHaveLength(1);
    for (const hotel of ["VFU", "Detelina", "Toro Negro", "Kabakum"]) {
      openHotel(hotel);
      expect(screen.getByRole("tabpanel", { name: hotel })).toBeTruthy();
      expect(panel().getByRole("heading", { name: hotel })).toBeTruthy();
      expect(panel().getByRole("button", { name: "Add room" })).toBeTruthy();
      expect(panel().getByText("No rooms added yet.")).toBeTruthy();
    }
  });
  it("moves between hotel tabs with the arrow keys", () => {
    render(wrap(<RoomsTab />));
    fireEvent.keyDown(screen.getByRole("tab", { name: "VFU" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Detelina" }).getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Detelina" }));
  });
  it("lists guests inside their room and counts only confirmed stays in the balance", () => {
    state.rooms[0] = { ...room, capacity: 3, occupants: [{ id: "ticket-a", ticketId: "ticket-a", name: "ANNA", days: 3 }], locks: [{ draftId: "held", name: "BORIS", expiresAt: state.now + 60000 }] };
    render(wrap(<RoomsTab tickets={[ticketA]} users={users} />));
    openHotel("Detelina");
    const table = within(panel().getByRole("table"));
    expect(table.getAllByRole("row")).toHaveLength(2);
    expect(table.getByRole("rowheader").textContent).toContain("101");
    expect(table.getByText("ANNA IVANOVA")).toBeTruthy();
    expect(table.getByText("ABC123 · Full Pass · Maria · 3 nights")).toBeTruthy();
    expect(table.getByText("Held · 1:00")).toBeTruthy();
    expect(table.getByText("1 bed free")).toBeTruthy();
    expect(table.getByText("€180.00")).toBeTruthy();
    const remaining = panel().getByText("Remaining to pay");
    expect(remaining.nextElementSibling.textContent).toBe("€100.00");
    expect(remaining.nextElementSibling.nextElementSibling.textContent).toBe("195.58 BGN");
    expect(screen.getByRole("tab", { name: "Detelina" }).getAttribute("aria-describedby")).toBeTruthy();
  });
  it("prefills a new room's hotel rate and saves a negotiated rate and board", async () => {
    render(wrap(<RoomsTab />));
    openHotel("Detelina");
    fireEvent.click(panel().getByRole("button", { name: "Add room" }));
    const modal = within(screen.getByRole("dialog", { name: "Add room · Detelina" }));
    const rate = modal.getByLabelText("Price per person / night (€)");
    expect(rate.value).toBe("65");
    fireEvent.change(rate, { target: { value: "61.5" } });
    fireEvent.change(modal.getByLabelText("Room number / name"), { target: { value: "413" } });
    fireEvent.change(modal.getByLabelText("Capacity"), { target: { value: "3" } });
    fireEvent.change(modal.getByLabelText("Board / Meals"), { target: { value: "breakfast" } });
    fireEvent.click(modal.getByRole("button", { name: "Save room" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("/api/rooms/manage", expect.objectContaining({ action: "create", hotelId: "Detelina", roomNumber: "413", capacity: 3, roomType: "triple", board: "breakfast", pricePerPersonPerNight: 61.5, isBlocked: false })));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("status").textContent).toBe("Changes saved.");
  });
  it("blocks and deletes a room from its edit dialog, with an inline delete confirmation", async () => {
    render(wrap(<RoomsTab />));
    openHotel("Detelina");
    fireEvent.click(panel().getByRole("button", { name: "Edit room 101" }));
    let modal = within(screen.getByRole("dialog", { name: "Edit room · Detelina" }));
    fireEvent.click(modal.getByRole("checkbox", { name: /Lock room for promoters/ }));
    fireEvent.click(modal.getByRole("button", { name: "Save room" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("/api/rooms/manage", expect.objectContaining({ action: "update", roomId: "room-a", isBlocked: true, allowedPromoterIds: [] })));

    fireEvent.click(panel().getByRole("button", { name: "Edit room 101" }));
    modal = within(screen.getByRole("dialog"));
    fireEvent.click(modal.getByRole("button", { name: "Delete room" }));
    expect(state.request).toHaveBeenCalledTimes(1);
    const confirmation = within(modal.getByRole("group", { name: "Delete room 101?" }));
    fireEvent.click(confirmation.getByRole("button", { name: "Delete room" }));
    await waitFor(() => expect(state.request).toHaveBeenLastCalledWith("/api/rooms/manage", { action: "delete", roomId: "room-a" }));
  });
  it("cannot delete a room that still has guests", () => {
    state.rooms[0].occupants = [{ id: "ticket-a", ticketId: "ticket-a", days: 3 }];
    render(wrap(<RoomsTab tickets={[ticketA]} />));
    openHotel("Detelina");
    fireEvent.click(panel().getByRole("button", { name: "Edit room 101" }));
    const modal = within(screen.getByRole("dialog"));
    expect(modal.getByRole("button", { name: "Delete room" }).disabled).toBe(true);
    expect(modal.getByText("Release all occupants and holds before deleting")).toBeTruthy();
  });
  it("changes a guest's nights, moves them, or releases the bed from one dialog", async () => {
    state.rooms[0].occupants = [{ id: "ticket-a", ticketId: "ticket-a", name: "ANNA IVANOVA", days: 3 }];
    state.rooms.push({ ...room, id: "room-b", roomNumber: "102", occupants: [] });
    render(wrap(<RoomsTab tickets={[ticketA]} />));
    openHotel("Detelina");
    const manage = () => { fireEvent.click(panel().getByRole("button", { name: "Manage stay for ANNA IVANOVA" })); return within(screen.getByRole("dialog", { name: "Manage stay" })); };

    let modal = manage();
    fireEvent.change(modal.getByLabelText("Nights"), { target: { value: "4" } });
    fireEvent.click(modal.getByRole("button", { name: "Save allocation" }));
    await waitFor(() => expect(state.request).toHaveBeenLastCalledWith("/api/rooms/manage", { action: "days", ticketId: "ticket-a", sourceRoomId: "room-a", days: 4 }));

    modal = manage();
    fireEvent.change(modal.getByLabelText("Room"), { target: { value: "room-b" } });
    fireEvent.click(modal.getByRole("button", { name: "Save allocation" }));
    await waitFor(() => expect(state.request).toHaveBeenLastCalledWith("/api/rooms/manage", { action: "assign", ticketId: "ticket-a", roomId: "room-b", sourceRoomId: "room-a", days: 3 }));

    modal = manage();
    fireEvent.click(modal.getByRole("button", { name: "Release bed" }));
    fireEvent.click(within(modal.getByRole("group", { name: "Release this bed? The festival pass stays valid." })).getByRole("button", { name: "Release bed" }));
    await waitFor(() => expect(state.request).toHaveBeenLastCalledWith("/api/rooms/manage", { action: "evict", ticketId: "ticket-a", sourceRoomId: "room-a" }));
  });
  it("assigns an unallocated confirmed ticket to a free bed", async () => {
    const free = { id: "ticket-b", ticketID: "FREE01", userName: "BORIS PETROV", status: "active", roomId: null };
    render(wrap(<RoomsTab tickets={[free, { ...free, id: "pending", userName: "PENDING", status: "pending" }]} />));
    openHotel("Detelina");
    fireEvent.click(panel().getByRole("button", { name: "Assign guest" }));
    const modal = within(screen.getByRole("dialog", { name: "Assign a guest · Room 101" }));
    expect(modal.queryByRole("option", { name: /PENDING/ })).toBeNull();
    fireEvent.change(modal.getByLabelText("Attendee"), { target: { value: "ticket-b" } });
    fireEvent.click(modal.getByRole("button", { name: "Save allocation" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("/api/rooms/manage", { action: "assign", ticketId: "ticket-b", roomId: "room-a", days: 3 }));
  });
  it("lets admins fill a locked room and lists the promoters it is reserved for", async () => {
    const free = { id: "ticket-b", ticketID: "FREE01", userName: "BORIS PETROV", status: "active", roomId: null };
    state.rooms[0] = { ...room, isBlocked: true, allowedPromoterIds: ["amb-a"] };
    render(wrap(<RoomsTab tickets={[free]} users={users} />));
    openHotel("Detelina");
    expect(panel().getByText("Reserved for Maria")).toBeTruthy();
    fireEvent.click(panel().getByRole("button", { name: "Assign guest" }));
    const modal = within(screen.getByRole("dialog", { name: "Assign a guest · Room 101" }));
    expect(modal.getByRole("option", { name: /Room 101/ }).disabled).toBe(false);
    fireEvent.change(modal.getByLabelText("Attendee"), { target: { value: "ticket-b" } });
    fireEvent.click(modal.getByRole("button", { name: "Save allocation" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("/api/rooms/manage", { action: "assign", ticketId: "ticket-b", roomId: "room-a", days: 3 }));
  });
  it("reserves a locked room for chosen promoters", async () => {
    const promoters = [{ id: "amb-a", role: "promoter", promoterDisplayName: "Maria", accommodationAccess: true }, { id: "amb-b", role: "promoter", displayName: "Petar", accommodationAccess: true }, { id: "amb-bg", role: "promoter", displayName: "Ivan" }, { id: "fan", role: "user", displayName: "Fan" }];
    render(wrap(<RoomsTab users={promoters} />));
    openHotel("Detelina");
    fireEvent.click(panel().getByRole("button", { name: "Edit room 101" }));
    const modal = within(screen.getByRole("dialog", { name: "Edit room · Detelina" }));
    expect(modal.queryByLabelText("Search promoters")).toBeNull();
    fireEvent.click(modal.getByRole("checkbox", { name: /Lock room for promoters/ }));
    expect(modal.queryByText("Fan")).toBeNull();
    // Promoters without accommodation access cannot be given a locked room.
    expect(modal.queryByText("Ivan")).toBeNull();
    fireEvent.change(modal.getByLabelText("Search promoters"), { target: { value: "pet" } });
    expect(modal.queryByRole("checkbox", { name: /Maria/ })).toBeNull();
    fireEvent.click(modal.getByRole("checkbox", { name: /Petar/ }));
    expect(modal.getByRole("button", { name: "Remove Petar" })).toBeTruthy();
    fireEvent.click(modal.getByRole("button", { name: "Save room" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("/api/rooms/manage", expect.objectContaining({ action: "update", isBlocked: true, allowedPromoterIds: ["amb-b"] })));
  });
  it("adds a guest without a pass by name, then moves and releases them", async () => {
    render(wrap(<RoomsTab />));
    openHotel("Detelina");
    fireEvent.click(panel().getByRole("button", { name: "Assign guest" }));
    let modal = within(screen.getByRole("dialog", { name: "Assign a guest · Room 101" }));
    fireEvent.click(modal.getByRole("radio", { name: "No pass" }));
    expect(modal.queryByLabelText("Attendee")).toBeNull();
    const save = modal.getByRole("button", { name: "Save allocation" });
    expect(save.disabled).toBe(true);
    fireEvent.change(modal.getByLabelText("Guest name"), { target: { value: "Elena Georgieva" } });
    fireEvent.change(modal.getByLabelText("Nights"), { target: { value: "2" } });
    fireEvent.click(save);
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("/api/rooms/manage", { action: "addGuest", roomId: "room-a", name: "Elena Georgieva", days: 2 }));
    cleanup();

    state.rooms[0].occupants = [{ id: "guest_1", guestId: "guest_1", roomOnly: true, name: "ELENA GEORGIEVA", days: 2 }];
    state.rooms.push({ ...room, id: "room-b", roomNumber: "102", isBlocked: true });
    render(wrap(<RoomsTab />));
    openHotel("Detelina");
    const table = within(panel().getByRole("table"));
    expect(table.getByText(/· No pass/)).toBeTruthy();
    expect(table.queryByText(/No matching ticket/)).toBeNull();
    const manage = () => { fireEvent.click(panel().getByRole("button", { name: "Manage stay for ELENA GEORGIEVA" })); return within(screen.getByRole("dialog", { name: "Manage stay" })); };
    modal = manage();
    expect(modal.queryByText(/Legacy allocation/)).toBeNull();
    fireEvent.change(modal.getByLabelText("Room"), { target: { value: "room-b" } });
    fireEvent.click(modal.getByRole("button", { name: "Save allocation" }));
    await waitFor(() => expect(state.request).toHaveBeenLastCalledWith("/api/rooms/manage", { action: "moveGuest", guestId: "guest_1", sourceRoomId: "room-a", roomId: "room-b", days: 2 }));

    modal = manage();
    fireEvent.change(modal.getByLabelText("Nights"), { target: { value: "3" } });
    fireEvent.click(modal.getByRole("button", { name: "Save allocation" }));
    await waitFor(() => expect(state.request).toHaveBeenLastCalledWith("/api/rooms/manage", { action: "guestDays", guestId: "guest_1", sourceRoomId: "room-a", days: 3 }));

    modal = manage();
    fireEvent.click(modal.getByRole("button", { name: "Release bed" }));
    fireEvent.click(within(modal.getByRole("group", { name: /Release this bed/ })).getByRole("button", { name: "Release bed" }));
    await waitFor(() => expect(state.request).toHaveBeenLastCalledWith("/api/rooms/manage", { action: "evictGuest", guestId: "guest_1", sourceRoomId: "room-a" }));
  });
  it("persists signed adjustments and deposits from the hotel rates dialog", async () => {
    render(wrap(<RoomsTab />));
    fireEvent.click(screen.getByRole("button", { name: "Hotel rates & deposits" }));
    const modal = within(screen.getByRole("dialog"));
    fireEvent.change(modal.getByLabelText("Detelina · Adjustments (€)"), { target: { value: "-25" } });
    fireEvent.change(modal.getByLabelText("Detelina · Deposit (€)"), { target: { value: "80" } });
    fireEvent.click(modal.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("/api/rooms/manage", { action: "financials", hotels: expect.arrayContaining([{ hotelId: "Detelina", defaultRate: 65, deposit: 80, adjustments: -25 }]) }));
  });
  it("sets promoter prices separately and warns while a hotel has none", async () => {
    render(wrap(<RoomsTab />));
    openHotel("Detelina");
    expect(panel().getByText("No promoter price is set for Detelina, so promoters pay the hotel rate.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Promoter prices" }));
    const modal = within(screen.getByRole("dialog", { name: "Promoter prices" }));
    const price = modal.getByLabelText("Detelina · Promoter price / night (€)");
    fireEvent.change(price, { target: { value: "50" } });
    expect(modal.getByText("€150.00")).toBeTruthy();
    expect(modal.getByText("Below the hotel rate")).toBeTruthy();
    fireEvent.change(price, { target: { value: "70" } });
    expect(modal.queryByText("Below the hotel rate")).toBeNull();
    fireEvent.click(modal.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("/api/rooms/manage", { action: "promoterRates", hotels: [{ hotelId: "Detelina", promoterRate: 70 }] }));
  });
  it("never shows the promoter price in the hotel table", () => {
    state.financials = { Detelina: { defaultRate: 65, adjustments: 0, promoterRate: 70 } };
    state.rooms[0] = { ...room, promoterRate: 70, occupants: [{ id: "ticket-a", ticketId: "ticket-a", days: 3 }] };
    render(wrap(<RoomsTab tickets={[ticketA]} />));
    openHotel("Detelina");
    expect(panel().queryByText(/No promoter price/)).toBeNull();
    expect(within(panel().getByRole("table")).getByText("€180.00")).toBeTruthy();
    expect(panel().queryByText(/€210|€70/)).toBeNull();
  });
  it("filters rooms and shows match counts on every hotel tab", () => {
    state.rooms.push({ ...room, id: "room-b", roomNumber: "202", hotelId: "Kabakum" });
    render(wrap(<RoomsTab />));
    openHotel("Detelina");
    fireEvent.change(screen.getByLabelText("Search rooms"), { target: { value: "202" } });
    expect(panel().getByText("No rooms match these filters.")).toBeTruthy();
    expect(within(screen.getByRole("tab", { name: "Kabakum" })).getByText("1 match")).toBeTruthy();
    openHotel("Kabakum");
    expect(panel().getByText("202")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Blocked" }));
    expect(panel().queryByText("202")).toBeNull();
  });
  it("downloads the selected hotel as an Excel file containing every room", () => {
    const createObjectURL = vi.fn(() => "blob:rooms");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () { click.download = this.download; });
    render(wrap(<RoomsTab />));
    openHotel("Detelina");
    fireEvent.change(screen.getByLabelText("Search rooms"), { target: { value: "nothing matches" } });
    fireEvent.click(panel().getByRole("button", { name: "Excel" }));
    const blob = createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(click.download).toMatch(/^SSF-Detelina-\d{4}-\d{2}-\d{2}\.xlsx$/);
    click.mockRestore();
  });
  it("renders Bulgarian labels and price dialogs", () => {
    render(wrap(<RoomsTab />, bulgarian, "bg"));
    expect(screen.getByRole("tab", { name: "ВСУ" })).toBeTruthy();
    expect(screen.getByRole("tabpanel", { name: "ВСУ" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Цени и депозити на хотелите" }));
    expect(within(screen.getByRole("dialog")).getByLabelText("Detelina · Корекции (€)")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Цени за промоутъри" }));
    expect(within(screen.getByRole("dialog")).getByLabelText("Detelina · Цена за промоутъри / нощ (€)")).toBeTruthy();
  });
});
