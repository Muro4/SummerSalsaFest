import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import english from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ popup: vi.fn(), request: vi.fn(), rooms: [] }));
vi.mock("@/lib/useRooms", () => ({ default: () => ({ rooms: mocks.rooms, loading: false, error: false, now: Date.now(), retry: vi.fn() }) }));
vi.mock("@/lib/room-client", () => ({ roomRequest: mocks.request, roomError: (t, error) => t(`errors.${error.message}`) }));
vi.mock("@/lib/firebase", () => ({ auth: { currentUser: { getIdToken: async () => "token" } } }));
vi.mock("@/components/PopupProvider", () => ({ usePopup: () => ({ showPopup: mocks.popup }) }));
import HistoryTab from "@/components/promoter/HistoryTab";
import SendTicketButton from "@/components/promoter/SendTicketButton";
import EditableEmail from "@/components/promoter/EditableEmail";

const ticket = { id: "ticket-a", ticketID: "ABC123", userName: "TEST DANCER", passType: "Full Pass", festivalYear: 2027, status: "active", guestEmail: "dancer@example.com", promoterId: "amb-a" };
const wrap = children => render(<NextIntlClientProvider locale="en" messages={english}>{children}</NextIntlClientProvider>);
beforeEach(() => { vi.clearAllMocks(); mocks.rooms = []; vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows next festival year records with Send instead of View, including disabled empty-email actions", () => {
  wrap(<HistoryTab paidTickets={[ticket, { ...ticket, id: "ticket-b", guestEmail: "" }]} selectedYear="2027" setSelectedYear={vi.fn()} setFullScreenTicket={vi.fn()} />);
  const table = screen.getByRole("table");
  const buttons = within(table).getAllByRole("button", { name: "Send" });
  expect(buttons).toHaveLength(2);
  expect(buttons[0].disabled).toBe(false);
  expect(buttons[1].disabled).toBe(true);
  expect(within(table).queryByTitle("View Ticket")).toBeNull();
  expect(table.querySelector("tbody tr").className).toContain("hover:bg-gray-100");
});

it("asks the server to send the pass once, without a file, and without triggering the row action", async () => {
  const rowAction = vi.fn();
  wrap(<div onClick={rowAction}><SendTicketButton roster={{ ...ticket, email: ticket.guestEmail }} /></div>);
  const button = screen.getByRole("button", { name: "Send" });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(mocks.popup).toHaveBeenCalledWith(expect.objectContaining({ type: "success" })));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ email: ticket.guestEmail, ticket: { id: ticket.id }, locale: "en" });
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer token");
  expect(rowAction).not.toHaveBeenCalled();
});

it("reports delivery failures and re-enables Send for retry", async () => {
  fetch.mockResolvedValue({ ok: false });
  wrap(<SendTicketButton roster={{ ...ticket, email: ticket.guestEmail }} />);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(mocks.popup).toHaveBeenCalledWith(expect.objectContaining({ type: "error" })));
  expect(screen.getByRole("button", { name: "Send" }).disabled).toBe(false);
});

it("does not send when the attached email is missing or whitespace", () => {
  wrap(<SendTicketButton roster={{ ...ticket, email: "  " }} />);
  const button = screen.getByRole("button", { name: "Send" });
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(fetch).not.toHaveBeenCalled();
});

it("edits on focus, saves on Enter once, and updates Send with the saved recipient", async () => {
  mocks.request.mockImplementation(async (_path, body) => ({ email: body.email }));
  function History() {
    const [tickets, setTickets] = React.useState([{ ...ticket, guestEmail: "" }]);
    return <HistoryTab paidTickets={tickets} selectedYear="2027" setSelectedYear={vi.fn()} setFullScreenTicket={vi.fn()}
      onEmailSaved={(id, email) => setTickets(previous => previous.map(row => row.id === id ? { ...row, guestEmail: email } : row))} />;
  }
  wrap(<History />);
  const table = within(screen.getByRole("table"));
  expect(table.getByRole("columnheader", { name: "Email" })).toBeTruthy();
  expect(table.getByRole("button", { name: "Send" }).disabled).toBe(true);
  fireEvent.focus(table.getByRole("button", { name: "Edit email for TEST DANCER" }));
  const input = table.getByRole("textbox");
  fireEvent.change(input, { target: { value: " NEW@example.com " } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(table.getByRole("button", { name: "Send" }).disabled).toBe(false));
  expect(mocks.request).toHaveBeenCalledTimes(1);
  expect(mocks.request).toHaveBeenCalledWith("/api/tickets/email", { ticketId: ticket.id, email: "new@example.com" });
  expect(table.getByText("new@example.com")).toBeTruthy();
});

it("saves on blur and shows pending feedback until the request completes", async () => {
  let resolve;
  mocks.request.mockReturnValue(new Promise(done => { resolve = done; }));
  const onSaved = vi.fn();
  wrap(<EditableEmail ticket={ticket} onSaved={onSaved} />);
  fireEvent.click(screen.getByRole("button"));
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "edited@example.com" } });
  fireEvent.blur(input);
  expect(input.readOnly).toBe(true);
  expect(screen.getByLabelText("Saving email")).toBeTruthy();
  resolve({ email: "edited@example.com" });
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(ticket.id, "edited@example.com"));
  expect(screen.getByRole("status", { name: "Email saved" })).toBeTruthy();
});

it("keeps failed edits available to retry and rejects invalid addresses", async () => {
  mocks.request.mockRejectedValue(new Error("offline"));
  wrap(<EditableEmail ticket={ticket} />);
  fireEvent.click(screen.getByRole("button"));
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "invalid" } });
  fireEvent.blur(input);
  expect(screen.getByRole("alert").textContent).toBe("Enter a valid email address.");
  expect(mocks.request).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "retry@example.com" } });
  fireEvent.blur(input);
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Could not save"));
  expect(input.value).toBe("retry@example.com");
  expect(input.readOnly).toBe(false);
});

it("cancels edits with Escape without saving", () => {
  wrap(<EditableEmail ticket={ticket} />);
  fireEvent.click(screen.getByRole("button"));
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "cancel@example.com" } });
  fireEvent.keyDown(input, { key: "Escape" });
  expect(mocks.request).not.toHaveBeenCalled();
  expect(screen.getByRole("button").textContent).toBe(ticket.guestEmail);
});

describe("history totals and name changes", () => {
  const stat = label => screen.getAllByText(label).find(node => node.tagName === "DT").nextElementSibling.textContent;
  const history = (tickets, props = {}) => wrap(<HistoryTab paidTickets={tickets} selectedYear="2027" setSelectedYear={vi.fn()} setFullScreenTicket={props.open || vi.fn()} onTicketUpdated={props.updated} />);
  const openRename = () => {
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Change name for TEST DANCER" }));
    return within(screen.getByRole("dialog", { name: "Change pass owner" }));
  };
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-03-01T12:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); });

  it("separates passes, stored accommodation prices, name-change fees and commission", () => {
    history([
      { ...ticket, price: 140, commission: 10, accommodation: "Detelina", accommodationPrice: 195 },
      { ...ticket, id: "ticket-b", passType: "Performers Pass", price: 85, commission: 5, nameChangeFees: 25, nameChanges: [{ fee: 25 }] },
    ]);
    expect(stat("Passes")).toBe("€225.00");
    expect(stat("Accommodation")).toBe("€195.00");
    expect(stat("Name-change fees")).toBe("€25.00");
    expect(stat("Commission")).toBe("−€15.00");
    expect(stat("Amount Owed")).toBe("€430.00");
    const renamed = within(within(screen.getByRole("table")).getAllByRole("row")[2]);
    expect(renamed.getByText("€105.00")).toBeTruthy();
    expect(renamed.getByText("incl. €25.00 fee")).toBeTruthy();
    expect(renamed.getByText("Renamed")).toBeTruthy();
  });

  it("changes the pass owner for free until 7 July without opening the ticket", async () => {
    mocks.request.mockResolvedValue({ userName: "MARIA PETROVA", nameChangeFees: 0, nameChanges: [{ fee: 0 }], fee: 0 });
    const updated = vi.fn();
    const open = vi.fn();
    history([ticket], { updated, open });
    const dialog = openRename();
    expect(dialog.getByText("Free of charge until 7 July.")).toBeTruthy();
    const save = dialog.getByRole("button", { name: "Change name" });
    expect(save.disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText("New attendee name"), { target: { value: "maria petrova" } });
    fireEvent.click(save);
    await waitFor(() => expect(updated).toHaveBeenCalledWith("ticket-a", { userName: "MARIA PETROVA", nameChangeFees: 0, nameChanges: [{ fee: 0 }] }));
    expect(mocks.request).toHaveBeenCalledWith("/api/tickets/name", { ticketId: "ticket-a", name: "MARIA PETROVA", expectedFee: 0 });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.popup).toHaveBeenCalledWith(expect.objectContaining({ type: "success", message: "The pass now belongs to MARIA PETROVA." }));
    expect(open).not.toHaveBeenCalled();
  });

  it("shows and confirms the €25 fee between 8 and 26 July", async () => {
    vi.setSystemTime(new Date("2027-07-10T10:00:00+03:00"));
    mocks.request.mockResolvedValue({ userName: "MARIA PETROVA", nameChangeFees: 25, nameChanges: [{ fee: 25 }], fee: 25 });
    history([ticket], { updated: vi.fn() });
    expect(screen.getByText("Name changes €25 until 26 July")).toBeTruthy();
    const dialog = openRename();
    expect(dialog.getByText("A €25 fee applies and will be added to your amount owed.")).toBeTruthy();
    fireEvent.change(dialog.getByLabelText("New attendee name"), { target: { value: "Maria Petrova" } });
    fireEvent.click(dialog.getByRole("button", { name: "Change name · €25" }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/api/tickets/name", { ticketId: "ticket-a", name: "MARIA PETROVA", expectedFee: 25 }));
  });

  it("keeps the dialog open with the reason when the server refuses", async () => {
    mocks.request.mockRejectedValue(new Error("nameChangeFeeChanged"));
    history([ticket]);
    const dialog = openRename();
    fireEvent.change(dialog.getByLabelText("New attendee name"), { target: { value: "MARIA PETROVA" } });
    fireEvent.click(dialog.getByRole("button", { name: "Change name" }));
    await waitFor(() => expect(dialog.getByRole("alert").textContent).toBe(english.RoomSystem.errors.nameChangeFeeChanged));
  });

  it("rejects an invalid or unchanged name before calling the server", () => {
    history([ticket]);
    const dialog = openRename();
    const input = dialog.getByLabelText("New attendee name");
    fireEvent.change(input, { target: { value: "MARIA 2" } });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(dialog.getByRole("button", { name: "Change name" }).disabled).toBe(true);
    fireEvent.change(input, { target: { value: "test dancer" } });
    expect(dialog.getByRole("button", { name: "Change name" }).disabled).toBe(true);
  });

  it("removes name changes from 27 July", () => {
    vi.setSystemTime(new Date("2027-07-27T00:00:00+03:00"));
    history([ticket]);
    expect(screen.queryByRole("button", { name: "Change name for TEST DANCER" })).toBeNull();
    expect(screen.getByText("Name changes closed")).toBeTruthy();
  });

  it("shows each pass's commission and a subtle status indicator", () => {
    history([
      { ...ticket, price: 140, commission: 10 },
      { ...ticket, id: "ticket-b", status: "used", passType: "Performers Pass", price: 85, commission: 5 },
    ]);
    const table = within(screen.getByRole("table"));
    expect(table.queryByRole("columnheader", { name: "Commission" })).toBeNull();
    const [active, used] = table.getAllByRole("row").slice(1).map(row => within(row));
    expect(active.getByText("€10.00 deducted")).toBeTruthy();
    expect(used.getByText("€5.00 deducted")).toBeTruthy();
    expect(active.getByTitle("Active")).toBeTruthy();
    expect(used.getByTitle("Checked in")).toBeTruthy();
    expect(used.queryByRole("button", { name: /Change name/ })).toBeNull();
  });
});

describe("editing pass type and accommodation", () => {
  const room = { id: "room-1", hotelId: "Detelina", roomNumber: "101", capacity: 2, pricePerPersonPerNight: 60, promoterRate: 70, occupants: [{ id: "ticket-a", ticketId: "ticket-a" }], locks: [] };
  const other = { id: "room-2", hotelId: "Kabakum", roomNumber: "7", capacity: 2, pricePerPersonPerNight: 40, promoterRate: 50, occupants: [], locks: [] };
  const stayed = { ...ticket, price: 140, commission: 10, accommodation: "Detelina", roomId: "room-1", days: 3, accommodationPrice: 210 };
  const history = (tickets, updated = vi.fn(), canBook = true) => wrap(<HistoryTab paidTickets={tickets} selectedYear="2027" setSelectedYear={vi.fn()} setFullScreenTicket={vi.fn()} onTicketUpdated={updated} canBook={canBook} />);
  const table = () => within(screen.getByRole("table"));
  const confirmPopup = () => mocks.popup.mock.calls.at(-1)[0].onConfirm();
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-07-10T10:00:00+03:00")); mocks.rooms = [room, other]; });
  afterEach(() => { vi.useRealTimers(); });

  it("shows nothing about accommodation to a promoter without access, but still lets them change the pass", () => {
    history([stayed, { ...ticket, id: "ticket-b" }], vi.fn(), false);
    expect(screen.queryByText(/accommodation/i)).toBeNull();
    expect(screen.queryByLabelText(/accommodation/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Change room for/ })).toBeNull();
    expect(screen.queryByText("Detelina")).toBeNull();
    expect(screen.getByText("Passes + fees − commission")).toBeTruthy();
    expect(table().getAllByLabelText("Change pass type for TEST DANCER").length).toBeGreaterThan(0);
  });

  it("shows the room number next to the hotel", () => {
    history([stayed]);
    expect(table().getByRole("button", { name: "Change room for TEST DANCER (now room 101)" })).toBeTruthy();
    expect(table().getByText("€210.00")).toBeTruthy();
  });

  it("changes the pass type at today's price after confirming the price and commission", async () => {
    mocks.request.mockResolvedValue({ ticket: { passType: "Performers Pass", price: 90, commission: 5 } });
    const updated = vi.fn();
    history([stayed], updated);
    fireEvent.change(table().getByLabelText("Change pass type for TEST DANCER"), { target: { value: "Performers Pass" } });
    expect(mocks.popup).toHaveBeenCalledWith(expect.objectContaining({ message: "TEST DANCER will have a Performers Pass. New pass price: €90.00. Your commission: €5.00. Your amount owed updates automatically." }));
    expect(mocks.request).not.toHaveBeenCalled();
    confirmPopup();
    await waitFor(() => expect(updated).toHaveBeenCalledWith("ticket-a", { passType: "Performers Pass", price: 90, commission: 5 }));
    expect(mocks.request).toHaveBeenCalledWith("/api/tickets/edit", { ticketId: "ticket-a", action: "passType", passType: "Performers Pass" });
  });

  it("moves the guest to a room in another hotel at that room's stay price", async () => {
    mocks.request.mockResolvedValue({ ticket: { roomId: "room-2", accommodation: "Kabakum", days: 3, accommodationPrice: 150 } });
    const updated = vi.fn();
    history([stayed], updated);
    fireEvent.change(table().getByLabelText("Change accommodation for TEST DANCER"), { target: { value: "Kabakum" } });
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("€150.00")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Assign bed" }));
    await waitFor(() => expect(updated).toHaveBeenCalledWith("ticket-a", expect.objectContaining({ roomId: "room-2", accommodationPrice: 150 })));
    expect(mocks.request).toHaveBeenCalledWith("/api/tickets/edit", { ticketId: "ticket-a", action: "room", roomId: "room-2" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("adds accommodation to a pass that had none", async () => {
    mocks.rooms = [{ ...room, occupants: [] }];
    mocks.request.mockResolvedValue({ ticket: { roomId: "room-1", accommodation: "Detelina", days: 3, accommodationPrice: 210 } });
    history([{ ...ticket, price: 140, commission: 10, accommodation: "None", roomId: null }]);
    fireEvent.change(table().getByLabelText("Change accommodation for TEST DANCER"), { target: { value: "Detelina" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Assign bed" }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/api/tickets/edit", { ticketId: "ticket-a", action: "room", roomId: "room-1" }));
  });

  it("keeps the room picker open with the reason when the bed is gone", async () => {
    mocks.request.mockRejectedValue(new Error("roomFull"));
    history([stayed]);
    fireEvent.change(table().getByLabelText("Change accommodation for TEST DANCER"), { target: { value: "Kabakum" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Assign bed" }));
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe(english.RoomSystem.errors.roomFull));
  });

  it("removes accommodation after confirmation", async () => {
    mocks.request.mockResolvedValue({ ticket: { roomId: null, accommodation: "None", days: 0, accommodationPrice: 0 } });
    history([stayed]);
    fireEvent.change(table().getByLabelText("Change accommodation for TEST DANCER"), { target: { value: "None" } });
    expect(mocks.popup).toHaveBeenCalledWith(expect.objectContaining({ message: "TEST DANCER will no longer stay at Detelina. €210.00 is taken off your amount owed." }));
    confirmPopup();
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/api/tickets/edit", { ticketId: "ticket-a", action: "room", roomId: null }));
  });

  it("allows changes until 18 July 23:59 and then shows them read-only, room number included", () => {
    vi.setSystemTime(new Date("2027-07-18T23:59:59+03:00"));
    history([stayed]);
    expect(table().getByLabelText("Change pass type for TEST DANCER")).toBeTruthy();
    expect(screen.getByText("Pass & accommodation changes until 18 July, 23:59")).toBeTruthy();
    cleanup();
    vi.setSystemTime(new Date("2027-07-19T00:00:00+03:00"));
    history([stayed]);
    expect(table().queryByLabelText("Change pass type for TEST DANCER")).toBeNull();
    expect(table().queryByLabelText("Change accommodation for TEST DANCER")).toBeNull();
    expect(table().getByText("Room 101")).toBeTruthy();
    expect(screen.getByText("Pass & accommodation changes closed")).toBeTruthy();
  });

  it("leaves out passes bought on the website, which were paid by card", () => {
    history([stayed, { ...ticket, id: "ticket-web", userName: "WEB BUYER", promoterId: null, price: 145 }]);
    expect(table().queryByText("WEB BUYER")).toBeNull();
    expect(screen.getAllByText("Passes").find(node => node.tagName === "DT").nextElementSibling.textContent).toBe("€140.00");
  });

  it("shows when a name was changed", () => {
    history([{ ...ticket, nameChanges: [{ from: "ANNA IVANOVA", to: "TEST DANCER", fee: 0, changedAt: "2027-07-12T11:05:00.000Z" }] }]);
    const badge = table().getByTitle("ANNA IVANOVA → TEST DANCER · 12.07.2027 14:05");
    expect(badge.textContent).toContain("Renamed");
    expect(badge.textContent).toContain("12.07.2027");
  });

  it("keeps rows compact: no ticket ID, and a quiet add-accommodation control when there is none", () => {
    history([{ ...ticket, price: 140, commission: 10 }]);
    // The send button keeps an off-screen copy of the ticket for the PDF; the visible cells hold no ID.
    const visible = [...screen.getByRole("table").querySelectorAll("td")].filter(cell => !cell.querySelector("[aria-hidden='true'].fixed"));
    expect(visible.map(cell => cell.textContent).join(" ")).not.toContain("ABC123");
    expect(within(table().getByLabelText("Change accommodation for TEST DANCER")).getByRole("option", { name: "+ Accommodation" })).toBeTruthy();
  });
});
