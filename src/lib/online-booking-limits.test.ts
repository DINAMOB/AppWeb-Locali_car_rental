import { describe, expect, it } from "vitest";
import { onlineLatestStart, onlinePeriodError } from "./online-booking-limits";
import { RENTAL_POLICY } from "./rental-policy";

const now = new Date("2026-12-16T06:00:00Z");
const DAY = 24 * 3_600_000;
const at = (ms: number) => new Date(now.getTime() + ms);

describe("onlinePeriodError", () => {
  it("accepts an ordinary rental", () => {
    expect(onlinePeriodError({ start: at(2 * DAY), end: at(5 * DAY) }, now)).toBeNull();
  });

  it("refuses a pick-up within the preparation time", () => {
    expect(onlinePeriodError({ start: at(3_600_000), end: at(3 * DAY) }, now)).toBe("startTooSoon");
  });

  it("caps the length at maxOnlineRentalDays", () => {
    const max = RENTAL_POLICY.maxOnlineRentalDays;
    expect(onlinePeriodError({ start: at(DAY), end: at((1 + max) * DAY) }, now)).toBeNull();
    expect(onlinePeriodError({ start: at(DAY), end: at((1 + max) * DAY + 60_000) }, now)).toBe(
      "tooLong",
    );
  });

  it("caps how far ahead the pick-up may be", () => {
    const latest = onlineLatestStart(now);
    expect(latest).toEqual(new Date("2027-12-16T06:00:00Z"));
    const end = (start: Date) => new Date(start.getTime() + 3 * DAY);
    expect(onlinePeriodError({ start: latest, end: end(latest) }, now)).toBeNull();
    const later = new Date(latest.getTime() + 60_000);
    expect(onlinePeriodError({ start: later, end: end(later) }, now)).toBe("tooFarAhead");
  });
});
