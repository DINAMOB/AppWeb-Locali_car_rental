import "server-only";
import { fleetCounts, monthBounds, occupancyPercent } from "@/lib/dashboard";
import { agencyToday } from "@/lib/fleet-care";
import { prisma } from "@/lib/prisma";
import { agencyDateTime } from "@/lib/rental-search";
import { endsAfter } from "@/lib/open-end";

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

  const [vehicles, out, garage, bookings, invoices, pendingConfirmation, requests] =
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
          ...endsAfter(monthStart < now ? monthStart : now),
        },
        select: { startAt: true, endAt: true },
      }),
      prisma.invoice.aggregate({
        where: { issuedAt: { gte: monthStart, lt: monthEnd } },
        _sum: { totalCents: true },
        _count: true,
      }),
      // Starting within 7 days and still PENDING. Since D32 every booking is created CONFIRMED with
      // the deposit taken at the counter (checked at the handover): what waits here is a booking
      // without an account waiting for its link, or a courtesy car waiting for its purchase order.
      prisma.booking.count({
        where: { status: "PENDING", startAt: { gte: now, lt: weekEnd } },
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
    overdue: out.filter((b) => b.endAt !== null && b.endAt < now).length,
    occupancyMonth: occupancyPercent(bookings, fleet.total, monthStart, monthEnd),
    occupancyWeek: occupancyPercent(bookings, fleet.total, now, weekEnd),
    revenueMonthCents: invoices._sum.totalCents ?? 0,
    invoicesMonth: invoices._count,
    pendingConfirmation,
    requests: requests[0] + requests[1],
    discountRequests: requests[1],
  };
}
