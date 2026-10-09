import { z } from "zod";

export const VEHICLE_CATEGORIES = ["CITY", "COMPACT", "SUV", "MINIVAN", "VAN"] as const;
export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];

export const FUEL_TYPES = ["ELECTRIC", "PETROL", "DIESEL"] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

/**
 * The agency is in Réunion: UTC+4 all year round, no daylight saving time.
 * Customers type agency local times; they are stored in UTC.
 */
export const AGENCY_UTC_OFFSET = "+04:00";

export const DEFAULT_PICKUP_TIME = "09:00";
export const DEFAULT_RETURN_TIME = "09:00";

/** "2026-10-20" + "09:30" (agency time) -> Date, or null if invalid. */
export function agencyDateTime(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00${AGENCY_UTC_OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Billed days: every started 24 h counts as a full day (minimum 1). */
export function rentalDays(start: Date, end: Date): number {
  return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86_400_000));
}

const raw = z.object({
  start: z.string().optional(),
  startTime: z.string().optional(),
  end: z.string().optional(),
  endTime: z.string().optional(),
  fuel: z.enum(FUEL_TYPES).optional().catch(undefined),
  category: z.enum(VEHICLE_CATEGORIES).optional().catch(undefined),
});

type VehicleFilter = { fuel?: FuelType; category?: VehicleCategory };

export type RentalSearch =
  | ({ kind: "none" } & VehicleFilter) // no dates: show the whole fleet
  | ({ kind: "valid"; start: Date; end: Date; days: number } & VehicleFilter)
  | { kind: "invalid"; error: "invalidDates" | "endBeforeStart" | "startInPast" };

/** Reads ?start=&startTime=&end=&endTime=&fuel=&category= from the URL. */
export function parseRentalSearch(
  params: Record<string, string | string[] | undefined>,
  now: Date,
): RentalSearch {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  const p = raw.parse({
    start: first(params.start),
    startTime: first(params.startTime),
    end: first(params.end),
    endTime: first(params.endTime),
    fuel: first(params.fuel),
    category: first(params.category),
  });
  const filter = { fuel: p.fuel, category: p.category };

  if (!p.start && !p.end) return { kind: "none", ...filter };
  if (!p.start || !p.end) return { kind: "invalid", error: "invalidDates" };

  const start = agencyDateTime(p.start, p.startTime ?? DEFAULT_PICKUP_TIME);
  const end = agencyDateTime(p.end, p.endTime ?? DEFAULT_RETURN_TIME);
  if (!start || !end) return { kind: "invalid", error: "invalidDates" };
  if (end <= start) return { kind: "invalid", error: "endBeforeStart" };
  if (start < now) return { kind: "invalid", error: "startInPast" };

  return { kind: "valid", start, end, days: rentalDays(start, end), ...filter };
}
