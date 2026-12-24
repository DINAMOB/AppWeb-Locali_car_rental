import "server-only";
import { prisma } from "@/lib/prisma";
import { isRateable } from "@/lib/rating";

export type RatingSummary = { average: number; count: number };

/**
 * Rates (or re-rates) a finished booking. The booking is looked up with the user id from
 * the session, so nobody can rate someone else's rental.
 */
export async function rateBooking(
  userId: string,
  bookingId: string,
  stars: number,
  now: Date,
): Promise<{ ok: true } | { ok: false; error: "notRateable" }> {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: {
      id: true,
      vehicleId: true,
      status: true,
      endAt: true,
      inspections: { select: { kind: true } },
    },
  });
  if (!booking || !isRateable(booking, now)) return { ok: false, error: "notRateable" };

  await prisma.rating.upsert({
    where: { bookingId: booking.id },
    create: { bookingId: booking.id, vehicleId: booking.vehicleId, stars },
    update: { stars },
  });
  return { ok: true };
}

/** Average stars and number of ratings per vehicle; vehicles without ratings are absent. */
export async function getRatingSummaries(
  vehicleIds: string[],
): Promise<Map<string, RatingSummary>> {
  if (vehicleIds.length === 0) return new Map();
  const rows = await prisma.rating.groupBy({
    by: ["vehicleId"],
    where: { vehicleId: { in: vehicleIds } },
    _avg: { stars: true },
    _count: { _all: true },
  });
  return new Map(
    rows.map((r) => [r.vehicleId, { average: r._avg.stars ?? 0, count: r._count._all }]),
  );
}
