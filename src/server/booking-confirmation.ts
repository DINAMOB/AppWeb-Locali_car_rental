import "server-only";
import { prisma } from "@/lib/prisma";
import { nightApprovalDue } from "@/lib/night-hours";

/** "toApprove": address proven, a night booking now waits for staff (D62); "waiting": it already did. */
export type LinkConfirmation = "confirmed" | "toApprove" | "waiting" | "already" | "expired";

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
      select: { status: true, expiresAt: true, userId: true, needsApproval: true },
    });
    if (!booking) return "expired";
    if (booking.status === "CONFIRMED" || booking.status === "COMPLETED") return "already";
    if (isWaitingForStaff(booking)) return "waiting";
    if (booking.status !== "PENDING" || !booking.expiresAt || booking.expiresAt <= now) {
      return "expired";
    }
    const { count } = await tx.booking.updateMany({
      where: { id: bookingId, status: "PENDING", expiresAt: { gt: now } },
      data: {
        status: booking.needsApproval ? "PENDING" : "CONFIRMED",
        expiresAt: null,
        // A night booking (D62): staff's hour starts with the click, the request being proven.
        approvalDueAt: booking.needsApproval ? nightApprovalDue(now) : null,
      },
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
    return booking.needsApproval ? "toApprove" : "confirmed";
  });
}

/** A night booking whose address is proven and that staff has not accepted yet (D62). */
const isWaitingForStaff = (b: { status: string; needsApproval: boolean; expiresAt: Date | null }) =>
  b.status === "PENDING" && b.needsApproval && b.expiresAt === null;

/** What the confirmation page shows before the click: the booking still to confirm, or not. */
export async function bookingLinkState(bookingId: string, now: Date) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      reference: true,
      status: true,
      expiresAt: true,
      needsApproval: true,
      startAt: true,
      endAt: true,
      vehicle: { select: { brand: true, model: true } },
    },
  });
  if (!booking) return null;
  const state: LinkConfirmation | "toConfirm" =
    booking.status === "CONFIRMED" || booking.status === "COMPLETED"
      ? "already"
      : isWaitingForStaff(booking)
        ? "waiting"
        : booking.status === "PENDING" && booking.expiresAt && booking.expiresAt > now
          ? "toConfirm"
          : "expired";
  return { ...booking, state };
}
