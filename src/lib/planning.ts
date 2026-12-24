import { z } from "zod";
import { agencyToday } from "./fleet-care";
import { agencyDateTime, FUEL_TYPES, VEHICLE_CATEGORIES } from "./rental-search";
import type { FuelType, VehicleCategory } from "./rental-search";

// Back office planning (/admin/planning): one row per vehicle, one column per agency day.
// Pure: days are "YYYY-MM-DD" strings in agency time (Réunion, UTC+4, no daylight saving).

export const PLANNING_SPANS = [7, 14, 31] as const;
export type PlanningSpan = (typeof PLANNING_SPANS)[number];
export const DEFAULT_PLANNING_SPAN: PlanningSpan = 14;

/** What the planning can show: bookings by status, and staff appointments (garage, inspection…). */
export const PLANNING_EVENTS = ["CONFIRMED", "PENDING", "COMPLETED", "APPOINTMENT"] as const;
export type PlanningEvent = (typeof PLANNING_EVENTS)[number];

/**
 * Quick views of the planning, one at a time: what the agency looks for (free cars to sell, cars
 * whose booking still waits for its deposit, cars at the garage). "busy" was the old busyOnly.
 */
export const PLANNING_VIEWS = ["all", "busy", "free", "pending", "garage"] as const;
export type PlanningView = (typeof PLANNING_VIEWS)[number];

/** Longest search text (brand, model or plate). */
const MAX_SEARCH = 60;

export type PlanningParams = {
  /** First day shown, agency time. */
  start: string;
  days: PlanningSpan;
  category?: VehicleCategory;
  fuel?: FuelType;
  showInactive: boolean;
  /** Event types shown; all of them by default. */
  show: PlanningEvent[];
  /** Brand, model or plate contains this. */
  q?: string;
  /** Vehicles with at least one shown event in the period only. */
  busyOnly: boolean;
  /** Quick view; "busy" when an old link has busyOnly=1. */
  view: PlanningView;
  /** Show the discounts running in the period (?discounts=1). */
  discounts: boolean;
  /** Phones: one day at a time (the usual question) or the grid, car by car. */
  by: "day" | "car";
  /** Day shown one at a time, inside the window: today when it is there. */
  day: string;
};

const DAY_MS = 86_400_000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day ("2026-02-30" is not). */
function isDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** "2026-10-30" + 3 -> "2026-11-02". Calendar arithmetic, no time zone involved. */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `from` to `to` ("2026-10-30", "2026-11-02" -> 3). */
function dayDiff(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Saturday or Sunday. */
export function isWeekend(day: string): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/** The `count` agency days of the window, from `start`. */
export function planningDays(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

/** Window as instants: [start 00:00 agency time, day after the last one 00:00). */
export function planningBounds(start: string, count: number): { from: Date; to: Date } {
  // Both are valid days here (parsePlanningParams checked `start`).
  return {
    from: agencyDateTime(start, "00:00")!,
    to: agencyDateTime(addDays(start, count), "00:00")!,
  };
}

export type BookingSpan = {
  /** Index of the first day cell covered, 0-based. */
  first: number;
  /** Number of day cells covered (at least 1). */
  length: number;
  /** Starts before the window: the bar is cut on the left. */
  clippedStart: boolean;
  /** Ends after the window: the bar is cut on the right. */
  clippedEnd: boolean;
};

/**
 * Day cells covered by a booking [startAt, endAt), or null when it misses the window.
 * A day partly used counts as covered (the exact times are in the bar's label); a booking
 * ending at 00:00 sharp does not cover that day, as in the DB constraint's [start, end).
 */
export function bookingSpan(
  window: { start: string; days: number },
  startAt: Date,
  endAt: Date,
): BookingSpan | null {
  const { from, to } = planningBounds(window.start, window.days);
  if (!(startAt < to && endAt > from) || endAt <= startAt) return null;
  const clippedStart = startAt < from;
  const clippedEnd = endAt > to;
  const first = clippedStart ? 0 : dayDiff(window.start, agencyToday(startAt));
  // Last instant inside the booking is endAt - 1 ms.
  const last = clippedEnd
    ? window.days - 1
    : dayDiff(window.start, agencyToday(new Date(endAt.getTime() - 1)));
  return { first, length: last - first + 1, clippedStart, clippedEnd };
}

/** Shortest bar drawn, in days: a rental of a few hours stays readable and easy to hit. */
const MIN_BAR = 0.6;

export type PlanningBar = BookingSpan & {
  /** Ends of the bar in days from the start of the window, hours included (2.5 = noon, day 3). */
  from: number;
  to: number;
  /** Empty part of the covered cells before and after the bar, 0 to 1 of their width. */
  before: number;
  after: number;
};

/**
 * A bar drawn at its hours inside the day cells it covers, or null when it misses the window: a
 * car back at 10:00 and out again at 14:00 shows two bars in the same day, side by side.
 */
export function planningBar(
  window: { start: string; days: number },
  startAt: Date,
  endAt: Date,
): PlanningBar | null {
  const span = bookingSpan(window, startAt, endAt);
  if (!span) return null;
  const origin = planningBounds(window.start, window.days).from.getTime();
  const at = (d: Date) => Math.min(window.days, Math.max(0, (d.getTime() - origin) / DAY_MS));
  let from = at(startAt);
  let to = at(endAt);
  if (to - from < MIN_BAR) to = Math.min(window.days, from + MIN_BAR);
  if (to - from < MIN_BAR) from = Math.max(0, to - MIN_BAR);
  const first = Math.floor(from);
  const length = Math.max(1, Math.ceil(to) - first);
  return {
    ...span,
    first,
    length,
    from,
    to,
    before: (from - first) / length,
    after: (first + length - to) / length,
  };
}

/**
 * Lane (sub-row) of each bar: bars that overlap are stacked instead of drawn on top of each
 * other. Bars must be sorted by `from`. Returns the lane of each and how many there are (one at
 * least).
 */
export function assignLanes(bars: { from: number; to: number }[]): {
  lanes: number[];
  count: number;
} {
  const ends: number[] = []; // where each lane is taken up to
  const lanes = bars.map((b) => {
    let lane = ends.findIndex((end) => end <= b.from);
    if (lane === -1) lane = ends.length;
    ends[lane] = b.to;
    return lane;
  });
  return { lanes, count: Math.max(1, ends.length) };
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

const raw = z.object({
  category: z.enum(VEHICLE_CATEGORIES).optional().catch(undefined),
  fuel: z.enum(FUEL_TYPES).optional().catch(undefined),
});

/**
 * Reads ?start=&days=&category=&fuel=&showInactive=&show=&q=&busyOnly= ; anything invalid falls
 * back to defaults. `show` repeats (one per event type); none at all means every type.
 */
export function parsePlanningParams(
  params: Record<string, string | string[] | undefined>,
  now: Date,
): PlanningParams {
  const asked = first(params.start);
  const today = agencyToday(now);
  const start = asked && isDay(asked) ? asked : today;
  const days =
    PLANNING_SPANS.find((s) => s === Number(first(params.days))) ?? DEFAULT_PLANNING_SPAN;
  const inWindow = (d: string | undefined): d is string =>
    d !== undefined && isDay(d) && d >= start && d < addDays(start, days);
  const day = first(params.day);
  const { category, fuel } = raw.parse({
    category: first(params.category),
    fuel: first(params.fuel),
  });
  return {
    start,
    days,
    category,
    fuel,
    showInactive: first(params.showInactive) === "1",
    show: parseShown(params.show),
    q: first(params.q)?.trim().slice(0, MAX_SEARCH) || undefined,
    busyOnly: first(params.busyOnly) === "1",
    view:
      PLANNING_VIEWS.find((v) => v === first(params.view)) ??
      (first(params.busyOnly) === "1" ? "busy" : "all"),
    discounts: first(params.discounts) === "1",
    by: first(params.by) === "car" ? "car" : "day",
    day: inWindow(day) ? day : inWindow(today) ? today : start,
  };
}

/**
 * Whether a vehicle row belongs to a quick view, from its bookings and appointments shown.
 * "Free" lists the cars to offer: one that must not go out (`blocked`: out of service, open
 * major damage, inspection overdue) is not, even with nothing planned.
 */
export function inPlanningView(
  view: PlanningView,
  row: { bookings: { status: string }[]; appointments: unknown[]; blocked?: boolean },
): boolean {
  const busy = row.bookings.length + row.appointments.length > 0;
  switch (view) {
    case "busy":
      return busy;
    case "free":
      return !busy && !row.blocked;
    case "pending":
      return row.bookings.some((b) => b.status === "PENDING");
    case "garage":
      return row.appointments.length > 0;
    default:
      return true;
  }
}

function parseShown(value: string | string[] | undefined): PlanningEvent[] {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  const shown = PLANNING_EVENTS.filter((e) => values.includes(e));
  return shown.length > 0 ? shown : [...PLANNING_EVENTS];
}

/** Query string of a planning URL, defaults left out so links stay short. */
export function planningQuery(
  params: PlanningParams,
  override: {
    start?: string | null;
    days?: PlanningSpan;
    view?: PlanningView;
    discounts?: boolean;
    by?: PlanningParams["by"];
    /** Left out by default: another period opens on its own first day. */
    day?: string;
  } = {},
): string {
  const discounts = override.discounts ?? params.discounts;
  const days = override.days ?? params.days;
  const view = override.view ?? params.view;
  const q = new URLSearchParams();
  const start = override.start === undefined ? params.start : override.start;
  if (start) q.set("start", start);
  if (days !== DEFAULT_PLANNING_SPAN) q.set("days", String(days));
  if (params.category) q.set("category", params.category);
  if (params.fuel) q.set("fuel", params.fuel);
  if (params.showInactive) q.set("showInactive", "1");
  if (params.show.length < PLANNING_EVENTS.length) for (const e of params.show) q.append("show", e);
  if (params.q) q.set("q", params.q);
  if (view !== "all") q.set("view", view);
  if (discounts) q.set("discounts", "1");
  if ((override.by ?? params.by) === "car") q.set("by", "car");
  if (override.day) q.set("day", override.day);
  const s = q.toString();
  return s ? `?${s}` : "";
}
