import "server-only";
import { prisma } from "@/lib/prisma";

export function listUsers() {
  return prisma.user.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, email: true, role: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export function getUserProfile(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { name: true, email: true, phone: true, licenseNumber: true, licenseVerifiedAt: true },
  });
}

/** Licences submitted but not yet verified by an admin. */
export function listPendingLicenseVerifications() {
  return prisma.user.findMany({
    where: { licenseNumber: { not: null }, licenseVerifiedAt: null, deletedAt: null },
    select: { id: true, name: true, email: true, licenseNumber: true },
    orderBy: { updatedAt: "asc" },
  });
}

export async function getAdminStats() {
  const [vehicles, upcomingBookings, customers] = await Promise.all([
    prisma.vehicle.count({ where: { active: true } }),
    prisma.booking.count({
      where: { status: { in: ["PENDING", "CONFIRMED"] }, endAt: { gte: new Date() } },
    }),
    prisma.user.count({ where: { role: "CLIENT", deletedAt: null } }),
  ]);
  return { vehicles, upcomingBookings, customers };
}

export type DeleteAccountResult = { ok: true } | { ok: false; error: "activeBooking" | "admin" };

/**
 * Account deletion requested by the customer (GDPR right to erasure).
 * - Refused while a booking is pending, ongoing or upcoming, and for admins (the site
 *   must keep one).
 * - No booking: the user row is deleted (sessions and sign-in accounts cascade).
 * - Past bookings: contracts and invoices must be kept (docs/legal.md section 4), so the
 *   row stays as an archive. Sign-in methods, sessions and contact details are erased and
 *   the email is freed; the name and licence number stay for invoices and ANTAI requests.
 */
export async function deleteUserAccount(userId: string, now: Date): Promise<DeleteAccountResult> {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { role: true, _count: { select: { bookings: true } } },
    });
    if (user.role === "ADMIN") return { ok: false, error: "admin" };

    const active = await tx.booking.count({
      where: { userId, status: { in: ["PENDING", "CONFIRMED"] }, endAt: { gt: now } },
    });
    if (active > 0) return { ok: false, error: "activeBooking" };

    if (user._count.bookings === 0) {
      await tx.user.delete({ where: { id: userId } });
      return { ok: true };
    }

    await tx.session.deleteMany({ where: { userId } });
    await tx.account.deleteMany({ where: { userId } });
    await tx.user.update({
      where: { id: userId },
      data: {
        deletedAt: now,
        // Unique and non-routable (.invalid TLD): the address can be used for a new account.
        email: `deleted-${userId}@deleted.invalid`,
        emailVerified: false,
        phone: null,
        image: null,
      },
    });
    return { ok: true };
  });
}
