import "server-only";
import { prisma } from "@/lib/prisma";

/** Bookings of one user. Callers pass the id from requireUser(), never from user input. */
export function listUserBookings(userId: string) {
  return prisma.booking.findMany({
    where: { userId },
    include: { vehicle: { select: { brand: true, model: true } } },
    orderBy: { startAt: "desc" },
  });
}

export function listAllBookings() {
  return prisma.booking.findMany({
    include: {
      vehicle: { select: { brand: true, model: true, plate: true } },
      user: { select: { name: true, email: true } },
    },
    orderBy: { startAt: "desc" },
    take: 100,
  });
}
