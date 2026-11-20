import { describe, expect, it } from "vitest";
import { fleetCounts, monthBounds, occupancyPercent } from "./dashboard";

const d = (iso: string) => new Date(iso);

describe("occupancyPercent", () => {
  const from = d("2026-11-01T00:00:00Z");
  const to = d("2026-11-11T00:00:00Z"); // 10 days
  it("counts only the part of each booking inside the period", () => {
    const bookings = [
      { startAt: d("2026-10-30T00:00:00Z"), endAt: d("2026-11-06T00:00:00Z") }, // 5 days inside
      { startAt: d("2026-11-08T00:00:00Z"), endAt: d("2026-11-20T00:00:00Z") }, // 3 days inside
    ];
    expect(occupancyPercent(bookings, 2, from, to)).toBe(40); // 8 of 20 car-days
  });
  it("no car or empty period: 0", () => {
    expect(occupancyPercent([], 0, from, to)).toBe(0);
    expect(occupancyPercent([], 3, to, from)).toBe(0);
  });
});

describe("monthBounds", () => {
  it("gives the month and the next one, across the year end", () => {
    expect(monthBounds("2026-11-20")).toEqual({ first: "2026-11-01", next: "2026-12-01" });
    expect(monthBounds("2026-12-05")).toEqual({ first: "2026-12-01", next: "2027-01-01" });
  });
});

describe("fleetCounts", () => {
  it("rented wins, then garage, then stopped; the rest is available", () => {
    const vehicles = [
      { id: "a", inService: true, majorDamage: false },
      { id: "b", inService: false, majorDamage: false },
      { id: "c", inService: true, majorDamage: true },
      { id: "d", inService: true, majorDamage: false },
      { id: "e", inService: true, majorDamage: false },
    ];
    expect(fleetCounts(vehicles, new Set(["a"]), new Set(["d", "a"]))).toEqual({
      total: 5,
      rented: 1,
      atGarage: 1,
      stopped: 2,
      available: 1,
    });
  });
});
