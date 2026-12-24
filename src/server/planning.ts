import "server-only";
import { endsAfter } from "@/lib/open-end";
import { prisma } from "@/lib/prisma";
import type { FuelType, VehicleCategory } from "@/lib/rental-search";
import { expireStaleBookings } from "./bookings";

/**
 * Back office planning: vehicles (brand, model) with their bookings intersecting [from, to)
 * and their open MAJOR damages (the car should not go out before repair).
 * PENDING and CONFIRMED block the slot as in the DB constraint Booking_no_overlap; COMPLETED
 * ones are shown for history; CANCELLED ones free the slot and are left out. Expired unpaid
 * bookings are released first, so they do not show as blocking. Callers run at request time.
 */
export async function getPlanning(filter: {
  from: Date;
  to: Date;
  category?: VehicleCategory;
  fuel?: FuelType;
  showInactive: boolean;
  /** Brand, model or plate contains this (case ignored). */
  q?: string;
}) {
  const { from, to, category, fuel, showInactive, q } = filter;
  await expireStaleBookings(new Date());
  return prisma.vehicle.findMany({
    where: {
      retiredAt: null,
      category,
      fuel,
      ...(!showInactive && { active: true }),
      ...(q && {
        OR: (["brand", "model", "plate"] as const).map((field) => ({
          [field]: { contains: q, mode: "insensitive" as const },
        })),
      }),
    },
    orderBy: [{ brand: "asc" }, { model: "asc" }, { plate: "asc" }],
    select: {
      id: true,
      brand: true,
      model: true,
      plate: true,
      active: true,
      category: true,
      inService: true,
      holdReason: true,
      technicalInspectionDueOn: true,
      bookings: {
        where: {
          OR: [
            {
              status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] },
              startAt: { lt: to },
              ...endsAfter(from),
            },
            // Out and not back: on the planning until its return is recorded.
            {
              status: "CONFIRMED",
              startAt: { lt: to },
              inspections: { some: { kind: "PICKUP" }, none: { kind: "RETURN" } },
            },
          ],
        },
        orderBy: { startAt: "asc" },
        select: {
          id: true,
          reference: true,
          status: true,
          startAt: true,
          endAt: true,
          user: { select: { name: true, phone: true } },
          inspections: { select: { kind: true } },
        },
      },
      // Staff appointments (technical inspection, garage…) block the car like a booking.
      appointments: {
        where: { startAt: { lt: to }, endAt: { gt: from } },
        orderBy: { startAt: "asc" },
        select: { id: true, kind: true, startAt: true, endAt: true },
      },
      _count: { select: { damages: { where: { severity: "MAJOR", repairId: null } } } },
    },
  });
}
