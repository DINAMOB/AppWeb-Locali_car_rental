import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/routing";
import { auth } from "@/lib/auth";
import type { DriverInput } from "@/lib/driver-form";
import { isPlainPersonName } from "@/lib/person-name";
import { prisma } from "@/lib/prisma";
import { createBooking, guestBookingExpiry, type CreateBookingResult } from "./bookings";
import { sendEmailAfterResponse } from "./email";
import { bookingLinkConfirmEmail } from "./email-templates";
import { saveDriverDetails } from "./users";

export type GuestBookingError = "invalidContact" | "emailTaken" | "signInToBook";

/** The name goes into emails sent to the address typed (isPlainPersonName). */
const personName = z.string().trim().refine(isPlainPersonName);
const contact = z.object({ name: personName, email: z.email() });

/**
 * A visitor books without signing in (D37, like the big renters: an account only if they want
 * one). The booking holds the car only until they click the link emailed to them
 * (guestBookingExpiry): whoever typed the address must own it before anything is confirmed.
 *
 * - New address: a customer row is created (no password), with the driver details typed. Box
 *   "create my account" ticked: the link also lets them choose a password (accountSetup email,
 *   confirmed by onPasswordReset, src/lib/auth.ts). Not ticked: a plain confirmation link
 *   (bookingLinkConfirm, src/server/booking-confirmation.ts); they can still choose a password
 *   later with "forgot password".
 * - Address of an existing customer: the booking goes to that account, confirmed the same way by
 *   the link. A visitor who did not prove the address never writes to the account: the driver
 *   details typed are frozen on the booking only (terms.driver), the profile stays as it is.
 * - Address of an account never confirmed but with a password (signInToBook): whoever chose that
 *   password may not own the address, the booking and its driver data must not land there.
 * - Address of a staff account: refused (emailTaken), staff sign in.
 * - A booking that fails (car taken, driver too young…) leaves no new row behind.
 */
export async function createGuestBooking(
  input: {
    name: string;
    email: string;
    createAccount: boolean;
    driver: DriverInput;
    vehicleId: string;
    period: { start: Date; end: Date };
    expectedTotalCents: number;
    terms: {
      termsVersion: string;
      termsAcceptedAt: Date;
      promoCode?: string | null;
      flightNumber?: string | null;
      customerNote?: string | null;
      optionIds?: string[];
    };
  },
  locale: Locale,
  now: Date,
): Promise<CreateBookingResult | { ok: false; error: GuestBookingError }> {
  const parsed = contact.safeParse({ name: input.name, email: input.email.trim().toLowerCase() });
  if (!parsed.success) return { ok: false, error: "invalidContact" };
  const { name, email } = parsed.data;

  let userId: string;
  let created = false;
  try {
    ({ id: userId } = await prisma.user.create({
      data: { name, email, locale },
      select: { id: true },
    }));
    created = true;
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    const existing = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        role: true,
        deletionScheduledAt: true,
        emailVerified: true,
        accounts: {
          where: { providerId: "credential", password: { not: null } },
          select: { id: true },
        },
      },
    });
    if (!existing || existing.role !== "CLIENT" || existing.deletionScheduledAt) {
      return { ok: false, error: "emailTaken" };
    }
    if (!existing.emailVerified && existing.accounts.length > 0) {
      return { ok: false, error: "signInToBook" };
    }
    userId = existing.id;
  }

  let result: Awaited<ReturnType<typeof createBooking>>;
  try {
    if (created) await saveDriverDetails(userId, input.driver);
    result = await createBooking(
      userId,
      input.vehicleId,
      input.period,
      input.expectedTotalCents,
      {
        ...input.terms,
        expiresAt: guestBookingExpiry(now, input.period.start),
        // Existing account: the visitor's details go on the booking, never on the profile.
        ...(!created && { driver: { name, ...input.driver } }),
      },
      locale,
      now,
    );
  } catch (e) {
    if (created) await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    throw e;
  }
  if (!result.ok) {
    if (created) await prisma.user.delete({ where: { id: userId } });
    return result;
  }
  if (created && input.createAccount) {
    // The link to confirm the booking and choose a password (template picked in src/lib/auth.ts).
    // The booking stands even if this fails: "forgot password" sends the same link.
    await auth.api
      .requestPasswordReset({ body: { email, redirectTo: `/${locale}/reset-password` } })
      .catch((e) => console.error("[guest booking: link email failed]", e));
  } else {
    const { booking } = result;
    sendEmailAfterResponse(
      bookingLinkConfirmEmail(email, locale, created ? name : booking.user.name, {
        id: booking.id,
        reference: booking.reference,
      }),
    );
  }
  return result;
}
