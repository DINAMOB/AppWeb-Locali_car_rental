// Rental business figures of the staff dashboard. Pure: tests.
import { endOrOpen } from "./open-end";
import { fleetGroup } from "./vehicle-state";

const HOUR_MS = 3_600_000;

/**
 * Occupancy of the fleet over [from, to): hours rented / hours the fleet could have been rented,
 * as a whole percentage (0 to 100). `vehicles`: cars offered on the site over that period.
 */
export function occupancyPercent(
  bookings: { startAt: Date; endAt: Date | null }[],
  vehicles: number,
  from: Date,
  to: Date,
): number {
  const span = (to.getTime() - from.getTime()) / HOUR_MS;
  if (vehicles <= 0 || span <= 0) return 0;
  const rented = bookings.reduce((sum, b) => {
    const start = Math.max(b.startAt.getTime(), from.getTime());
    const end = Math.min(endOrOpen(b.endAt).getTime(), to.getTime());
    return end > start ? sum + (end - start) / HOUR_MS : sum;
  }, 0);
  return Math.min(100, Math.round((rented / (span * vehicles)) * 100));
}

/** First day of the month of `day` (YYYY-MM-DD) and of the next month, as YYYY-MM-DD. */
export function monthBounds(day: string): { first: string; next: string } {
  const [y, m] = day.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  return { first: `${y}-${pad(m)}-01`, next };
}

/** Where each active car is now: what the "Fleet" tiles count. */
export type FleetCounts = {
  /** Shown on the site. */
  total: number;
  /** With a customer (picked up, not returned). */
  rented: number;
  /** At the garage or inspection now (appointment running). */
  atGarage: number;
  /** Not back in service, a major damage open or the inspection overdue (as the vehicles list). */
  stopped: number;
  /** Ready to go out now. */
  available: number;
};

export function fleetCounts(
  vehicles: { id: string; inService: boolean; majorDamage: boolean }[],
  rentedIds: ReadonlySet<string>,
  garageIds: ReadonlySet<string>,
): FleetCounts {
  let rented = 0;
  let atGarage = 0;
  let stopped = 0;
  for (const v of vehicles) {
    const group = fleetGroup({
      rented: rentedIds.has(v.id),
      atGarage: garageIds.has(v.id),
      inService: v.inService,
      blocked: v.majorDamage,
    });
    if (group === "rented") rented++;
    else if (group === "atGarage") atGarage++;
    else if (group === "stopped") stopped++;
  }
  return {
    total: vehicles.length,
    rented,
    atGarage,
    stopped,
    available: vehicles.length - rented - atGarage - stopped,
  };
}
