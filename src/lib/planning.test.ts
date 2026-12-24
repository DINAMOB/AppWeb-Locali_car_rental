import { describe, expect, it } from "vitest";
import {
  addDays,
  assignLanes,
  bookingSpan,
  inPlanningView,
  isWeekend,
  parsePlanningParams,
  planningBar,
  planningBounds,
  planningDays,
  planningQuery,
} from "./planning";

const NOW = new Date("2026-10-30T06:00:00Z"); // 10:00 in Réunion
const at = (iso: string) => new Date(iso);
// Window: 30 Oct to 5 Nov 2026 (7 days), agency time.
const WEEK = { start: "2026-10-30", days: 7 };

describe("days", () => {
  it("adds days across months and years", () => {
    expect(addDays("2026-10-30", 3)).toBe("2026-11-02");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-11-01", -7)).toBe("2026-10-25");
  });
  it("lists the window days", () => {
    expect(planningDays("2026-10-30", 4)).toEqual([
      "2026-10-30",
      "2026-10-31",
      "2026-11-01",
      "2026-11-02",
    ]);
  });
  it("spots weekends", () => {
    expect(isWeekend("2026-10-31")).toBe(true); // Saturday
    expect(isWeekend("2026-11-01")).toBe(true); // Sunday
    expect(isWeekend("2026-11-02")).toBe(false);
  });
  it("bounds the window at agency midnight (UTC+4)", () => {
    const { from, to } = planningBounds("2026-10-30", 7);
    expect(from.toISOString()).toBe("2026-10-29T20:00:00.000Z");
    expect(to.toISOString()).toBe("2026-11-05T20:00:00.000Z");
  });
});

describe("bookingSpan", () => {
  it("covers every day touched, even partly", () => {
    // 31 Oct 09:00 -> 2 Nov 18:00 agency time.
    expect(bookingSpan(WEEK, at("2026-10-31T05:00Z"), at("2026-11-02T14:00Z"))).toEqual({
      first: 1,
      length: 3,
      clippedStart: false,
      clippedEnd: false,
    });
  });
  it("does not cover the day of a return at 00:00 sharp", () => {
    // 31 Oct 09:00 -> 2 Nov 00:00 agency time = 1 Nov 20:00 UTC.
    expect(bookingSpan(WEEK, at("2026-10-31T05:00Z"), at("2026-11-01T20:00Z"))).toMatchObject({
      first: 1,
      length: 2,
    });
  });
  it("uses the agency day, not the UTC one", () => {
    // 30 Oct 22:00 UTC = 31 Oct 02:00 in Réunion; 31 Oct 21:00 UTC = 1 Nov 01:00.
    expect(bookingSpan(WEEK, at("2026-10-30T22:00Z"), at("2026-10-31T21:00Z"))).toMatchObject({
      first: 1,
      length: 2,
    });
    // 30 Oct 19:59 UTC = 30 Oct 23:59 in Réunion: still the first day.
    expect(bookingSpan(WEEK, at("2026-10-30T19:59Z"), at("2026-10-30T19:59:30Z"))).toMatchObject({
      first: 0,
      length: 1,
    });
  });
  it("clips bookings crossing the window edges", () => {
    expect(bookingSpan(WEEK, at("2026-10-25T05:00Z"), at("2026-10-31T05:00Z"))).toEqual({
      first: 0,
      length: 2,
      clippedStart: true,
      clippedEnd: false,
    });
    expect(bookingSpan(WEEK, at("2026-11-04T05:00Z"), at("2026-11-20T05:00Z"))).toEqual({
      first: 5,
      length: 2,
      clippedStart: false,
      clippedEnd: true,
    });
    expect(bookingSpan(WEEK, at("2026-10-01T05:00Z"), at("2026-12-01T05:00Z"))).toEqual({
      first: 0,
      length: 7,
      clippedStart: true,
      clippedEnd: true,
    });
  });
  it("is not clipped when it ends exactly at the window end", () => {
    expect(bookingSpan(WEEK, at("2026-11-05T05:00Z"), at("2026-11-05T20:00Z"))).toEqual({
      first: 6,
      length: 1,
      clippedStart: false,
      clippedEnd: false,
    });
  });
  it("ignores bookings outside the window, back to back with it", () => {
    // Ends at the window start ([start, end): no overlap), starts at the window end.
    expect(bookingSpan(WEEK, at("2026-10-28T05:00Z"), at("2026-10-29T20:00Z"))).toBeNull();
    expect(bookingSpan(WEEK, at("2026-11-05T20:00Z"), at("2026-11-07T05:00Z"))).toBeNull();
  });
});

describe("planningBar", () => {
  it("draws a bar at its hours inside the days it covers", () => {
    // 31 Oct 12:00 to 2 Nov 06:00 in Réunion.
    const bar = planningBar(WEEK, at("2026-10-31T08:00:00Z"), at("2026-11-02T02:00:00Z"))!;
    expect(bar).toMatchObject({ first: 1, length: 3, from: 1.5, to: 3.25 });
    expect(bar.before).toBeCloseTo(0.5 / 3);
    expect(bar.after).toBeCloseTo(0.75 / 3);
  });
  it("keeps a few hours readable, also at the end of the window", () => {
    const short = planningBar(WEEK, at("2026-10-30T04:00:00Z"), at("2026-10-30T06:00:00Z"))!;
    expect(short.to - short.from).toBeCloseTo(0.6);
    const last = planningBar(WEEK, at("2026-11-05T18:00:00Z"), at("2026-11-08T06:00:00Z"))!;
    expect(last.to).toBe(7);
    expect(last.to - last.from).toBeCloseTo(0.6);
    expect(last).toMatchObject({ first: 6, length: 1, clippedEnd: true });
  });
  it("misses the window", () => {
    expect(planningBar(WEEK, at("2026-10-01T04:00:00Z"), at("2026-10-02T06:00:00Z"))).toBeNull();
  });
});

describe("assignLanes", () => {
  it("keeps one lane when a car goes out again after it came back", () => {
    expect(
      assignLanes([
        { from: 0, to: 2.4 },
        { from: 2.4, to: 5 },
      ]),
    ).toEqual({ lanes: [0, 0], count: 1 });
  });
  it("stacks bars that overlap", () => {
    expect(
      assignLanes([
        { from: 0, to: 2 },
        { from: 1.5, to: 3 },
        { from: 2, to: 4 },
      ]),
    ).toEqual({ lanes: [0, 1, 0], count: 2 });
  });
  it("has one lane for an empty row", () => {
    expect(assignLanes([])).toEqual({ lanes: [], count: 1 });
  });
});

describe("parsePlanningParams", () => {
  it("defaults to 14 days from the agency's today", () => {
    expect(parsePlanningParams({}, NOW)).toEqual({
      start: "2026-10-30",
      days: 14,
      category: undefined,
      fuel: undefined,
      showInactive: false,
      show: ["CONFIRMED", "PENDING", "COMPLETED", "APPOINTMENT"],
      q: undefined,
      busyOnly: false,
      view: "all",
      discounts: false,
      by: "day",
      day: "2026-10-30",
    });
    // 30 Oct 21:00 UTC is already 31 Oct in Réunion.
    expect(parsePlanningParams({}, at("2026-10-30T21:00Z")).start).toBe("2026-10-31");
  });
  it("reads valid values", () => {
    expect(
      parsePlanningParams(
        { start: "2026-12-01", days: "31", category: "SUV", fuel: "DIESEL", showInactive: "1" },
        NOW,
      ),
    ).toEqual({
      start: "2026-12-01",
      days: 31,
      category: "SUV",
      fuel: "DIESEL",
      showInactive: true,
      show: ["CONFIRMED", "PENDING", "COMPLETED", "APPOINTMENT"],
      q: undefined,
      busyOnly: false,
      view: "all",
      discounts: false,
      by: "day",
      day: "2026-12-01",
    });
  });
  it("falls back on invalid values", () => {
    expect(
      parsePlanningParams(
        { start: "2026-02-30", days: "10", category: "TANK", fuel: ["x"], showInactive: "yes" },
        NOW,
      ),
    ).toEqual({
      start: "2026-10-30",
      days: 14,
      category: undefined,
      fuel: undefined,
      showInactive: false,
      show: ["CONFIRMED", "PENDING", "COMPLETED", "APPOINTMENT"],
      q: undefined,
      busyOnly: false,
      view: "all",
      discounts: false,
      by: "day",
      day: "2026-10-30",
    });
  });
  it("shows one day of the window on a phone, today when it is in it", () => {
    const read = (params: Record<string, string>) => parsePlanningParams(params, NOW);
    expect(read({ day: "2026-11-03" }).day).toBe("2026-11-03");
    expect(read({ day: "2026-12-25" }).day).toBe("2026-10-30");
    expect(read({ start: "2026-10-28" }).day).toBe("2026-10-30");
    expect(read({ start: "2026-11-20", day: "2026-10-30" }).day).toBe("2026-11-20");
    const byCar = read({ by: "car", day: "2026-11-03" });
    expect(planningQuery(byCar, { start: null })).toBe("?by=car");
    expect(planningQuery(byCar, { start: null, by: "day", day: "2026-11-03" })).toBe(
      "?day=2026-11-03",
    );
  });
});

describe("planning event filters", () => {
  it("reads the shown event types, the search and busy only", () => {
    const p = parsePlanningParams(
      { show: ["APPOINTMENT", "PENDING", "nope"], q: "  AB-123 ", busyOnly: "1" },
      NOW,
    );
    // Canonical order, unknown values dropped.
    expect(p.show).toEqual(["PENDING", "APPOINTMENT"]);
    expect(p.q).toBe("AB-123");
    expect(p.busyOnly).toBe(true);
    expect(planningQuery(p, { start: null })).toBe(
      "?show=PENDING&show=APPOINTMENT&q=AB-123&view=busy",
    );
  });
  it("shows everything when nothing valid is ticked", () => {
    expect(parsePlanningParams({ show: "x" }, NOW).show).toHaveLength(4);
  });
});

describe("planningQuery", () => {
  const params = parsePlanningParams({ days: "7", fuel: "PETROL" }, NOW);
  it("keeps the filters and leaves defaults out", () => {
    expect(planningQuery(params)).toBe("?start=2026-10-30&days=7&fuel=PETROL");
    expect(planningQuery(params, { start: null })).toBe("?days=7&fuel=PETROL");
    expect(planningQuery(parsePlanningParams({}, NOW), { start: null })).toBe("");
  });
});

describe("planning views", () => {
  it("reads the view, an old busyOnly link means busy", () => {
    expect(parsePlanningParams({ view: "pending" }, NOW).view).toBe("pending");
    expect(parsePlanningParams({ busyOnly: "1" }, NOW).view).toBe("busy");
    expect(parsePlanningParams({ view: "nope" }, NOW).view).toBe("all");
  });
  it("sorts a row into the views", () => {
    const pending = { bookings: [{ status: "PENDING" }], appointments: [] };
    const garage = { bookings: [], appointments: [{}] };
    const empty = { bookings: [], appointments: [] };
    expect(inPlanningView("pending", pending)).toBe(true);
    expect(inPlanningView("busy", garage)).toBe(true);
    expect(inPlanningView("garage", pending)).toBe(false);
    expect(inPlanningView("free", empty)).toBe(true);
    expect(inPlanningView("free", pending)).toBe(false);
    // Nothing planned but out of service (HS, garage, open major damage…): not offered.
    expect(inPlanningView("free", { ...empty, blocked: true })).toBe(false);
    expect(inPlanningView("all", { ...empty, blocked: true })).toBe(true);
  });
});
