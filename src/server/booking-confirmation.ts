import "server-only";
import { prisma } from "@/lib/prisma";

export type LinkConfirmation = "confirmed" | "already" | "expired";

/**
 * A booking made without signing in, confirmed from its emailed link (D37). The caller has checked
 * the link's token. Only while it still holds the car (PENDING, not expired): a released car may
 * have been booked by someone else since. The click proves the address: it is marked verified.
 */
export async function confirmBookingByLink(
  bookingId: string,
  now: Date,
): Promise<LinkConfirmation> {
  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: { status: true, expiresAt: true, userId: true },
    });
    if (!booking) return "expired";
    if (booking.status === "CONFIRMED" || booking.status === "COMPLETED") return "already";
    if (booking.status !== "PENDING" || !booking.expiresAt || booking.expiresAt <= now) {
      return "expired";
    }
    const { count } = await tx.booking.updateMany({
      where: { id: bookingId, status: "PENDING", expiresAt: { gt: now } },
      data: { status: "CONFIRMED", expiresAt: null },
    });
    if (count === 0) return "expired";
    // An account with a password chosen before the address was proven stays unverified: the
    // click proves who reads the mail, not who chose that password.
    const password = await tx.account.findFirst({
      where: { userId: booking.userId, providerId: "credential", password: { not: null } },
      select: { id: true },
    });
    if (!password) {
      await tx.user.update({ where: { id: booking.userId }, data: { emailVerified: true } });
    }
    return "confirmed";
  });
}

/** What the confirmation page shows before the click: the booking still to confirm, or not. */
export async function bookingLinkState(bookingId: string, now: Date) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      reference: true,
      status: true,
      expiresAt: true,
      startAt: true,
      endAt: true,
      vehicle: { select: { brand: true, model: true } },
    },
  });
  if (!booking) return null;
  const state: LinkConfirmation | "toConfirm" =
    booking.status === "CONFIRMED" || booking.status === "COMPLETED"
      ? "already"
      : booking.status === "PENDING" && booking.expiresAt && booking.expiresAt > now
        ? "toConfirm"
        : "expired";
  return { ...booking, state };
}
