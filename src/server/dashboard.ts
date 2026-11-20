import "server-only";
import { fleetCounts, monthBounds, occupancyPercent } from "@/lib/dashboard";
import { agencyToday } from "@/lib/fleet-care";
import { prisma } from "@/lib/prisma";
import { agencyDateTime } from "@/lib/rental-search";

const DAY_MS = 86_400_000;
const HOLDING = ["PENDING", "CONFIRMED", "COMPLETED"] as const;

/**
 * Figures a rental agency runs on, for the dashboard (caller has run requireAdmin()): where the
 * fleet is now, occupancy this month and the next 7 days, money of the month, what waits for a
 * staff decision. A handful of counts: the fleet is small, the overlaps are summed here.
 */
export async function getRentalDashboard(now: Date) {
  const today = agencyToday(now);
  const { first, next } = monthBounds(today);
  const monthStart = agencyDateTime(first, "00:00")!;
  const monthEnd = agencyDateTime(next, "00:00")!;
  const weekEnd = new Date(now.getTime() + 7 * DAY_MS);

  const [vehicles, out, garage, bookings, invoices, pendingDeposit, verifications, requests] =
    await Promise.all([
      prisma.vehicle.findMany({
        where: { active: true },
        select: {
          id: true,
          inService: true,
          technicalInspectionDueOn: true,
          _count: { select: { damages: { where: { repairId: null, severity: "MAJOR" } } } },
        },
      }),
      prisma.booking.findMany({
        where: {
          status: "CONFIRMED",
          inspections: { some: { kind: "PICKUP" }, none: { kind: "RETURN" } },
        },
        select: { vehicleId: true, endAt: true },
      }),
      prisma.vehicleAppointment.findMany({
        where: { startAt: { lte: now }, endAt: { gt: now } },
        select: { vehicleId: true },
      }),
      prisma.booking.findMany({
        where: {
          status: { in: [...HOLDING] },
          vehicle: { active: true },
          startAt: { lt: monthEnd > weekEnd ? monthEnd : weekEnd },
          endAt: { gt: monthStart < now ? monthStart : now },
        },
        select: { startAt: true, endAt: true },
      }),
      prisma.invoice.aggregate({
        where: { issuedAt: { gte: monthStart, lt: monthEnd } },
        _sum: { totalCents: true },
        _count: true,
      }),
      // Booked, starting within 7 days, no deposit yet: lapses if nothing happens.
      prisma.booking.count({
        where: { status: "PENDING", startAt: { gte: now, lt: weekEnd } },
      }),
      prisma.user.count({
        where: { licenseNumber: { not: null }, licenseVerifiedAt: null, deletedAt: null },
      }),
      Promise.all([
        prisma.cancellationRequest.count({ where: { status: "PENDING" } }),
        prisma.discountRequest.count({ where: { status: "PENDING" } }),
      ]),
    ]);

  const fleet = fleetCounts(
    vehicles.map((v) => ({
      id: v.id,
      inService: v.inService,
      majorDamage:
        v._count.damages > 0 ||
        (!!v.technicalInspectionDueOn &&
          v.technicalInspectionDueOn.toISOString().slice(0, 10) < today),
    })),
    new Set(out.map((b) => b.vehicleId)),
    new Set(garage.map((a) => a.vehicleId)),
  );
  return {
    fleet,
    /** Cars past their planned return and still out. */
    overdue: out.filter((b) => b.endAt < now).length,
    occupancyMonth: occupancyPercent(bookings, fleet.total, monthStart, monthEnd),
    occupancyWeek: occupancyPercent(bookings, fleet.total, now, weekEnd),
    revenueMonthCents: invoices._sum.totalCents ?? 0,
    invoicesMonth: invoices._count,
    pendingDeposit,
    verifications,
    requests: requests[0] + requests[1],
    discountRequests: requests[1],
  };
}
