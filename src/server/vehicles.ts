import "server-only";
import { z } from "zod";
import type { FuelType, VehicleCategory } from "@/lib/rental-search";
import { prisma } from "@/lib/prisma";

/**
 * Active vehicles, optionally limited to one fuel, one category and to those free on a
 * period. "Free" mirrors the DB constraint Booking_no_overlap: no PENDING or
 * CONFIRMED booking intersecting [start, end).
 */
export function listAvailableVehicles(filter: {
  fuel?: FuelType;
  category?: VehicleCategory;
  period?: { start: Date; end: Date };
}) {
  const { fuel, category, period } = filter;
  return prisma.vehicle.findMany({
    where: {
      active: true,
      fuel,
      category,
      ...(period && {
        bookings: {
          none: {
            status: { in: ["PENDING", "CONFIRMED"] },
            startAt: { lt: period.end },
            endAt: { gt: period.start },
          },
        },
      }),
    },
    orderBy: { dailyRateCents: "asc" },
  });
}

/** Fuel/category pairs that actually exist in the active fleet: an empty filter is never offered. */
export function listFleetOptions(): Promise<{ fuel: FuelType; category: VehicleCategory }[]> {
  return prisma.vehicle.findMany({
    where: { active: true },
    distinct: ["fuel", "category"],
    select: { fuel: true, category: true },
  });
}

/** Returns null for unknown or malformed ids (a non-UUID would make Postgres throw). */
export async function getActiveVehicle(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  return prisma.vehicle.findFirst({ where: { id, active: true } });
}

export function listAllVehicles() {
  return prisma.vehicle.findMany({ orderBy: [{ brand: "asc" }, { model: "asc" }] });
}
