import { describe, it, expect } from "vitest";
import { calculateFinalPrice, getPriceAtDate, pricingTable } from "../lib/pricing";

const [early, regular, late] = pricingTable["Full Pass"];

describe("Pricing Engine", () => {
  it("uses the early price until 31 March", () => {
    expect(getPriceAtDate("Full Pass", new Date("2027-02-15T12:00:00Z"))).toBe(early);
  });
  it("uses the regular price from April to May", () => {
    expect(getPriceAtDate("Full Pass", new Date("2027-04-10T12:00:00Z"))).toBe(regular);
  });
  it("uses the late price from June", () => {
    expect(getPriceAtDate("Full Pass", new Date("2027-06-10T12:00:00Z"))).toBe(late);
  });
  it("prices a date by its own festival season, whatever today is", () => {
    // From September, sales are for next year's festival, so the early price applies again.
    expect(getPriceAtDate("Full Pass", new Date("2026-09-15T12:00:00Z"))).toBe(early);
    expect(getPriceAtDate("Full Pass", new Date("2026-11-15T12:00:00Z"))).toBe(early);
  });
  it("returns 0 for an unknown pass type", () => {
    expect(getPriceAtDate("Fake VIP Pass", new Date("2027-02-15T12:00:00Z"))).toBe(0);
  });
  it("adds the 5 € online markup to paid passes only", () => {
    const date = new Date("2027-02-15T12:00:00Z");
    expect(calculateFinalPrice("Full Pass", true, date)).toBe(early + 5);
    expect(calculateFinalPrice("Full Pass", false, date)).toBe(early);
    expect(calculateFinalPrice("Free Full Pass", true, date)).toBe(0);
  });
});
