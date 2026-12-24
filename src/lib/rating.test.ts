import { describe, expect, it } from "vitest";
import { isRateable, parseStars } from "./rating";

const NOW = new Date("2026-10-09T06:00:00Z");
const past = new Date("2026-10-01T06:00:00Z");
const future = new Date("2026-10-20T06:00:00Z");
const PICKED_UP = [{ kind: "PICKUP" }];

describe("isRateable", () => {
  it("accepts a finished rental", () => {
    expect(isRateable({ status: "CONFIRMED", endAt: past, inspections: PICKED_UP }, NOW)).toBe(
      true,
    );
    expect(isRateable({ status: "COMPLETED", endAt: past, inspections: PICKED_UP }, NOW)).toBe(
      true,
    );
  });
  it("refuses a rental not over yet", () => {
    expect(isRateable({ status: "CONFIRMED", endAt: future, inspections: PICKED_UP }, NOW)).toBe(
      false,
    );
  });
  it("refuses a customer who never collected the car", () => {
    expect(isRateable({ status: "CONFIRMED", endAt: past, inspections: [] }, NOW)).toBe(false);
  });
  it("refuses pending and cancelled bookings", () => {
    expect(isRateable({ status: "PENDING", endAt: past, inspections: PICKED_UP }, NOW)).toBe(false);
    expect(isRateable({ status: "CANCELLED", endAt: past, inspections: PICKED_UP }, NOW)).toBe(
      false,
    );
  });
});

describe("parseStars", () => {
  it("accepts 1 to 5", () => {
    expect(parseStars("1")).toBe(1);
    expect(parseStars("5")).toBe(5);
  });
  it("rejects anything else", () => {
    for (const v of ["0", "6", "3.5", "", "abc", null]) expect(parseStars(v)).toBeNull();
  });
});
