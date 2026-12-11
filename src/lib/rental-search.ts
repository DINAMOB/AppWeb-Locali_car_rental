export const VEHICLE_CATEGORIES = ["CITY", "COMPACT", "SUV", "MINIVAN", "VAN"] as const;
export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];

export const FUEL_TYPES = ["ELECTRIC", "HYBRID", "PETROL", "DIESEL"] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

export const TRANSMISSIONS = ["MANUAL", "AUTOMATIC"] as const;
export type Transmission = (typeof TRANSMISSIONS)[number];

/** One combination present in the active fleet (listFleetOptions): drives which filters are offered. */
export type FleetOption = { fuel: FuelType; category: VehicleCategory; transmission: Transmission };

/**
 * The agency is in Réunion: UTC+4 all year round, no daylight saving time.
 * Customers type agency local times; they are stored in UTC.
 */
export const AGENCY_UTC_OFFSET = "+04:00";

export const DEFAULT_PICKUP_TIME = "09:00";

/**
 * The agency types the time the car actually left, even a little after (owner request
 * 2026-12-10): its start may be up to 10 minutes in the past. Online, the start is never past.
 */
export const AGENCY_PAST_START_MS = 10 * 60_000;
export const agencyEarliestStart = (now: Date) => new Date(now.getTime() - AGENCY_PAST_START_MS);
export const DEFAULT_RETURN_TIME = "09:00";

/** Times offered in the search form, 24-hour clock: "00:00", "00:15" … "23:45". */
export const TIME_SLOTS: readonly string[] = Array.from({ length: 96 }, (_, i) => {
  const minutes = i * 15;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

const QUARTER_MS = 15 * 60_000;
const AGENCY_OFFSET_MS = 4 * 3_600_000;

/**
 * Hours a pick-up is suggested by default (agency time): a search started in the evening
 * proposes the next morning. Any time can still be chosen.
 */
export const DEFAULT_DAY = { first: "08:00", last: "19:00" } as const;

/** Earliest pick-up offered by default: two hours from now, time to prepare the car. */
export const DEFAULT_LEAD_MINUTES = 120;

/**
 * Online, the server refuses a pick-up sooner than this (owner request 2026-12-11). Shorter than
 * the two hours greyed in the picker: a customer who took the first slot and then filled the form
 * for a while is not refused. The agency is not concerned (agencyEarliestStart).
 */
export const ONLINE_MIN_LEAD_MINUTES = 90;
export const onlineEarliestStart = (now: Date) =>
  new Date(now.getTime() + ONLINE_MIN_LEAD_MINUTES * 60_000);

/** Agency calendar day "YYYY-MM-DD" and time "HH:MM" of an instant. */
export function agencyDayAndTime(d: Date): { day: string; time: string } {
  const iso = new Date(d.getTime() + AGENCY_OFFSET_MS).toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/**
 * Time pre-filled in the agency booking form: the current time, to the minute, at the agency
 * (owner request 2026-12-11: "the time we are at"). Pure: the page passes `now`.
 */
export function agencyDefaultTime(now: Date): string {
  return agencyDayAndTime(now).time;
}

/**
 * Every minute from AGENCY_PAST_START_MS ago to now, at the agency: the agency may set the
 * pick-up a few minutes back (the time the car actually left), not only on a quarter hour.
 */
export function agencyRecentTimes(now: Date): string[] {
  const steps = AGENCY_PAST_START_MS / 60_000;
  return Array.from(
    { length: steps + 1 },
    (_, i) => agencyDayAndTime(new Date(now.getTime() - (steps - i) * 60_000)).time,
  );
}

/** The time list with `extra` times added in their place when not a quarter hour ("14:23"). */
export function timeSlotsWith(...extra: string[]): readonly string[] {
  const added = extra.filter((t) => !TIME_SLOTS.includes(t));
  return added.length === 0 ? TIME_SLOTS : [...new Set([...TIME_SLOTS, ...added])].sort();
}

/**
 * Earliest pick-up a customer can pick in the search (agency day and time): DEFAULT_LEAD_MINUTES
 * from now, rounded up to the next quarter. Unlike defaultSearchPeriod, never moved to the next
 * morning: in the evening, today's later slots stay open and only the gone ones are greyed out.
 */
export function earliestPickup(now: Date): { day: string; time: string } {
  return agencyDayAndTime(
    new Date(Math.ceil((now.getTime() + DEFAULT_LEAD_MINUTES * 60_000) / QUARTER_MS) * QUARTER_MS),
  );
}

/**
 * Dates pre-filled in the home search: pick-up DEFAULT_LEAD_MINUTES from now, rounded up to the next
 * quarter hour (a slot of the time list), return one day later at the same time (one billed
 * day). Pure: the page passes `now`.
 */
export function defaultSearchPeriod(now: Date) {
  let start = new Date(
    Math.ceil((now.getTime() + DEFAULT_LEAD_MINUTES * 60_000) / QUARTER_MS) * QUARTER_MS,
  );
  // Outside the agency's usual day (evening or night): the next morning at opening time.
  const first = agencyDayAndTime(start);
  if (first.time >= DEFAULT_DAY.last || first.time < DEFAULT_DAY.first) {
    const day =
      first.time < DEFAULT_DAY.first
        ? first.day
        : agencyDayAndTime(new Date(start.getTime() + 86_400_000)).day;
    start = agencyDateTime(day, DEFAULT_DAY.first)!;
  }
  const end = new Date(start.getTime() + 86_400_000);
  const s = agencyDayAndTime(start);
  const e = agencyDayAndTime(end);
  return { start: s.day, startTime: s.time, end: e.day, endTime: e.time };
}

/** "2026-10-20" + "09:30" (agency time) -> Date, or null if invalid. */
export function agencyDateTime(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00${AGENCY_UTC_OFFSET}`);
  if (Number.isNaN(d.getTime())) return null;
  // Read back in agency time: "2026-02-31" would otherwise slide silently to 3 March.
  const agency = new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 16);
  return agency === `${date}T${time}` ? d : null;
}

/** Billed days: every started 24 h counts as a full day (minimum 1). */
export function rentalDays(start: Date, end: Date): number {
  return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86_400_000));
}

/** The value when it is one of the list, otherwise nothing (an unknown filter is ignored). */
function oneOf<T extends string>(list: readonly T[], value: string | undefined): T | undefined {
  return (list as readonly string[]).includes(value ?? "") ? (value as T) : undefined;
}

type VehicleFilter = { fuel?: FuelType; category?: VehicleCategory; transmission?: Transmission };

export type RentalSearch =
  | ({ kind: "none" } & VehicleFilter) // no dates: show the whole fleet
  | ({ kind: "valid"; start: Date; end: Date; days: number } & VehicleFilter)
  | { kind: "invalid"; error: "invalidDates" | "endBeforeStart" | "startInPast" };

/**
 * A courtesy car (SAV) whose return is not known: the start alone, the end left empty (staff only,
 * the caller checked it is a partner booking). Same rules as parseRentalSearch for the start.
 */
export function parseOpenStart(
  params: Record<string, string | string[] | undefined>,
  now: Date,
): { kind: "open"; start: Date } | { kind: "invalid"; error: "invalidDates" | "startInPast" } {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  const day = first(params.start);
  const start = day ? agencyDateTime(day, first(params.startTime) ?? DEFAULT_PICKUP_TIME) : null;
  if (!start) return { kind: "invalid", error: "invalidDates" };
  if (start < now) return { kind: "invalid", error: "startInPast" };
  return { kind: "open", start };
}

/** Reads ?start=&startTime=&end=&endTime=&fuel=&category=&transmission= from the URL. */
export function parseRentalSearch(
  params: Record<string, string | string[] | undefined>,
  now: Date,
): RentalSearch {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  // No zod here: this file ships to the browser with the search form, zod would weigh 30 KB.
  const p = {
    start: first(params.start),
    startTime: first(params.startTime),
    end: first(params.end),
    endTime: first(params.endTime),
    fuel: oneOf(FUEL_TYPES, first(params.fuel)),
    category: oneOf(VEHICLE_CATEGORIES, first(params.category)),
    transmission: oneOf(TRANSMISSIONS, first(params.transmission)),
  };
  const filter = { fuel: p.fuel, category: p.category, transmission: p.transmission };

  if (!p.start && !p.end) return { kind: "none", ...filter };
  if (!p.start || !p.end) return { kind: "invalid", error: "invalidDates" };

  const start = agencyDateTime(p.start, p.startTime ?? DEFAULT_PICKUP_TIME);
  const end = agencyDateTime(p.end, p.endTime ?? DEFAULT_RETURN_TIME);
  if (!start || !end) return { kind: "invalid", error: "invalidDates" };
  if (end <= start) return { kind: "invalid", error: "endBeforeStart" };
  if (start < now) return { kind: "invalid", error: "startInPast" };

  return { kind: "valid", start, end, days: rentalDays(start, end), ...filter };
}
