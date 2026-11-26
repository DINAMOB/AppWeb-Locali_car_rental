import { describe, expect, it } from "vitest";
import { BOOKING_REFERENCE_PATTERN, generateBookingReference } from "./booking-reference";
import {
  agencyDateTime,
  defaultSearchPeriod,
  parseRentalSearch,
  rentalDays,
  TIME_SLOTS,
} from "./rental-search";

const NOW = new Date("2026-10-08T06:00:00Z"); // 10:00 in Réunion

describe("agencyDateTime", () => {
  it("reads times in Réunion time (UTC+4)", () => {
    expect(agencyDateTime("2026-10-20", "09:30")?.toISOString()).toBe("2026-10-20T05:30:00.000Z");
  });
  it("rejects malformed input", () => {
    expect(agencyDateTime("20/10/2026", "09:30")).toBeNull();
    expect(agencyDateTime("2026-13-40", "09:30")).toBeNull();
    expect(agencyDateTime("2026-10-20", "9h")).toBeNull();
  });
  it("rejects dates and times that do not exist instead of sliding them", () => {
    expect(agencyDateTime("2026-02-31", "09:30")).toBeNull();
    expect(agencyDateTime("2026-04-31", "09:30")).toBeNull();
    expect(agencyDateTime("2026-10-20", "24:30")).toBeNull();
    expect(agencyDateTime("2028-02-29", "23:45")?.toISOString()).toBe("2028-02-29T19:45:00.000Z");
  });
});

describe("rentalDays", () => {
  const at = (iso: string) => new Date(iso);
  it("counts every started 24 h as a day", () => {
    expect(rentalDays(at("2026-10-20T05:00Z"), at("2026-10-23T05:00Z"))).toBe(3);
    expect(rentalDays(at("2026-10-20T05:00Z"), at("2026-10-23T06:00Z"))).toBe(4);
  });
  it("bills at least one day", () => {
    expect(rentalDays(at("2026-10-20T05:00Z"), at("2026-10-20T08:00Z"))).toBe(1);
  });
});

describe("parseRentalSearch", () => {
  it("returns the whole fleet when no dates are given", () => {
    expect(parseRentalSearch({}, NOW)).toEqual({ kind: "none", category: undefined });
    expect(parseRentalSearch({ category: "SUV" }, NOW)).toEqual({ kind: "none", category: "SUV" });
  });

  it("parses a valid period with default times", () => {
    const r = parseRentalSearch({ start: "2026-10-20", end: "2026-10-23" }, NOW);
    expect(r).toMatchObject({ kind: "valid", days: 3 });
  });

  it("reads the fuel and ignores an unknown one", () => {
    expect(parseRentalSearch({ fuel: "ELECTRIC", category: "SUV" }, NOW)).toEqual({
      kind: "none",
      fuel: "ELECTRIC",
      category: "SUV",
    });
    expect(parseRentalSearch({ fuel: "STEAM" }, NOW)).toEqual({ kind: "none" });
  });

  it("reads the gearbox and ignores an unknown one", () => {
    expect(parseRentalSearch({ transmission: "AUTOMATIC" }, NOW)).toEqual({
      kind: "none",
      transmission: "AUTOMATIC",
    });
    expect(parseRentalSearch({ transmission: "CVT" }, NOW)).toEqual({ kind: "none" });
  });

  it("ignores an unknown category instead of failing", () => {
    const r = parseRentalSearch({ category: "TANK" }, NOW);
    expect(r).toEqual({ kind: "none", category: undefined });
  });

  it("reports the problem with invalid periods", () => {
    expect(parseRentalSearch({ start: "2026-10-20" }, NOW)).toEqual({
      kind: "invalid",
      error: "invalidDates",
    });
    expect(parseRentalSearch({ start: "2026-10-23", end: "2026-10-20" }, NOW)).toMatchObject({
      error: "endBeforeStart",
    });
    expect(parseRentalSearch({ start: "2026-10-01", end: "2026-10-03" }, NOW)).toMatchObject({
      error: "startInPast",
    });
  });
});

describe("generateBookingReference", () => {
  it("produces LOC- plus 6 unambiguous characters", () => {
    for (let i = 0; i < 200; i++)
      expect(generateBookingReference()).toMatch(BOOKING_REFERENCE_PATTERN);
  });
});

describe("TIME_SLOTS", () => {
  it("covers the day on a 24-hour clock, every 15 minutes", () => {
    expect(TIME_SLOTS).toHaveLength(96);
    expect(TIME_SLOTS.slice(0, 2)).toEqual(["00:00", "00:15"]);
    expect(TIME_SLOTS).toContain("13:30");
    expect(TIME_SLOTS.at(-1)).toBe("23:45");
  });
});

describe("defaultSearchPeriod", () => {
  it("starts two hours from now, rounded up to the next quarter hour, agency time", () => {
    // 10:07 in Réunion (06:07 UTC) -> 12:15, back the next day at 12:15
    expect(defaultSearchPeriod(new Date("2026-11-12T06:07:00Z"))).toEqual({
      start: "2026-11-12",
      startTime: "12:15",
      end: "2026-11-13",
      endTime: "12:15",
    });
  });

  it("keeps an exact quarter hour", () => {
    expect(defaultSearchPeriod(new Date("2026-11-12T06:00:00Z")).startTime).toBe("12:00");
  });

  it("moves to the next morning in the evening, at opening time", () => {
    // 23:10 in Réunion -> next day 08:00
    expect(defaultSearchPeriod(new Date("2026-11-12T19:10:00Z"))).toMatchObject({
      start: "2026-11-13",
      startTime: "08:00",
      end: "2026-11-14",
    });
    // 18:00 in Réunion: +2 h is 20:00, after the day -> next day 08:00
    expect(defaultSearchPeriod(new Date("2026-11-12T14:00:00Z")).startTime).toBe("08:00");
  });

  it("waits for the morning at night", () => {
    // 03:00 in Réunion (+2 h = 05:00) -> same day 08:00
    expect(defaultSearchPeriod(new Date("2026-11-12T23:00:00Z"))).toMatchObject({
      start: "2026-11-13",
      startTime: "08:00",
    });
  });

  it("is a valid search: in the future, one billed day, on a listed time slot", () => {
    const now = new Date("2026-11-12T06:07:00Z");
    const period = defaultSearchPeriod(now);
    expect(TIME_SLOTS).toContain(period.startTime);
    expect(parseRentalSearch(period, now)).toMatchObject({ kind: "valid", days: 1 });
  });
});
