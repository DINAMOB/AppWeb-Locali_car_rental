import "server-only";
import { prisma } from "@/lib/prisma";
import { nightApprovalDue } from "@/lib/night-hours";

/** Whether the account can sign in with a password: read before a reset writes one. */
export async function hasPassword(userId: string): Promise<boolean> {
  const credential = await prisma.account.findFirst({
    where: { userId, providerId: "credential", password: { not: null } },
    select: { id: true },
  });
  return credential !== null;
}

/**
 * What a reset link clicked proves, once the new password is written. `user` is the account as
 * it was before the click, `hadPassword` whether it had a password then.
 *
 * - The address is verified.
 * - Address not verified before: nobody had proven it was theirs. Passkeys and two-factor set up
 *   meanwhile may belong to whoever registered the address first (pre-registration takeover):
 *   they are removed, and the owner sets theirs up again. A verified account keeps them.
 * - Account without a password before: the link was the "choose your password" email of a
 *   booking made without an account, which names it; its pending bookings are confirmed. An
 *   account with a password never is: anyone can make a booking with its address, and only the
 *   booking's own link (/book/confirm/[id]) confirms that one.
 *
 * A night booking (needsApproval, D62) stays PENDING: its address is proven, staff accepts it.
 *
 * Returns the bookings confirmed or now waiting for staff, for the staff alert.
 */
export async function applyPasswordReset(
  user: { id: string; emailVerified: boolean },
  hadPassword: boolean,
  now: Date,
  /** When the link was emailed: a booking made later is not the one it named. */
  linkSentAt: Date = now,
): Promise<string[]> {
  return prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { emailVerified: true, ...(!user.emailVerified && { twoFactorEnabled: false }) },
    });
    if (!user.emailVerified) {
      await tx.passkey.deleteMany({ where: { userId: user.id } });
      await tx.twoFactor.deleteMany({ where: { userId: user.id } });
    }
    if (hadPassword) return [];
    const pending = await tx.booking.findMany({
      where: {
        userId: user.id,
        status: "PENDING",
        expiresAt: { gt: now },
        createdAt: { lte: linkSentAt },
      },
      select: { id: true },
    });
    const ids = pending.map((b) => b.id);
    if (ids.length > 0) {
      await tx.booking.updateMany({
        where: { id: { in: ids }, status: "PENDING", needsApproval: false },
        data: { expiresAt: null, status: "CONFIRMED" },
      });
      await tx.booking.updateMany({
        where: { id: { in: ids }, status: "PENDING", needsApproval: true },
        // Proven now: staff's hour to answer starts (D62).
        data: { expiresAt: null, approvalDueAt: nightApprovalDue(now) },
      });
    } else if (!user.emailVerified) {
      // First proof of the address, and every booking made with it lapsed unconfirmed: the driver
      // details came from a visitor who never proved it (createGuestBooking), not from its owner.
      await tx.user.updateMany({
        where: {
          id: user.id,
          licenseVerifiedAt: null,
          bookings: {
            some: { cancelReason: "notConfirmed" },
            every: { cancelReason: "notConfirmed" },
          },
        },
        data: {
          phone: null,
          birthDate: null,
          addressLine: null,
          postalCode: null,
          city: null,
          licenseNumber: null,
          idDocumentNumber: null,
          licenseIssuedOn: null,
          licenseExpiresOn: null,
        },
      });
    }
    return ids;
  });
}
