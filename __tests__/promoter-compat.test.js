import { describe, expect, it } from "vitest";
import {
  PROMOTER_ROLES, isPromoterRole, promoterDisplayNameOf, promoterIdOf, promoterNameOf, promoterRateOf,
} from "@/lib/promoter-compat";
import { canEditTicket } from "@/lib/ticket-edit";
import { promoterRate } from "@/lib/rooms";

// The role, fields and rates were stored under "ambassador" before the rename. Until the migration
// has rewritten them, old and new documents must behave the same (remove with lib/promoter-compat.js).
describe("promoter rename compatibility", () => {
  it("accepts the new and the legacy role", () => {
    expect(PROMOTER_ROLES).toEqual(["promoter", "ambassador"]);
    expect(isPromoterRole("promoter")).toBe(true);
    expect(isPromoterRole("ambassador")).toBe(true);
    expect(isPromoterRole("user")).toBe(false);
    expect(isPromoterRole("admin")).toBe(false);
  });
  it("reads the new field names first and falls back to the old ones", () => {
    expect(promoterIdOf({ promoterId: "new", ambassadorId: "old" })).toBe("new");
    expect(promoterIdOf({ ambassadorId: "old" })).toBe("old");
    expect(promoterIdOf({})).toBe(null);
    expect(promoterNameOf({ ambassadorName: "Old Crew" })).toBe("Old Crew");
    expect(promoterRateOf({ ambassadorRate: 40 })).toBe(40);
    expect(promoterRateOf({ promoterRate: 45, ambassadorRate: 40 })).toBe(45);
    expect(promoterDisplayNameOf({ ambassadorDisplayName: "Salsa Crew" })).toBe("Salsa Crew");
    expect(promoterDisplayNameOf(undefined)).toBe("");
  });
  it("keeps a pass registered under the old name editable and its room priced", () => {
    const ticket = { status: "active", ambassadorId: "p1", festivalYear: new Date().getFullYear() };
    const now = new Date(`${ticket.festivalYear}-01-15T12:00:00Z`);
    expect(canEditTicket({ ...ticket, ambassadorId: undefined }, now)).toBe(false);
    expect(canEditTicket(ticket, now)).toBe(canEditTicket({ ...ticket, ambassadorId: undefined, promoterId: "p1" }, now));
    expect(promoterRate({ ambassadorRate: 40, pricePerPersonPerNight: 60 })).toBe(40);
  });
});
