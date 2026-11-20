import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/routing";
import { auth } from "@/lib/auth";
import type { DriverInput } from "@/lib/driver-form";
import { prisma } from "@/lib/prisma";
import { createBooking, guestBookingExpiry, type CreateBookingResult } from "./bookings";
import { saveDriverDetails } from "./users";

export type GuestBookingError = "invalidContact" | "emailTaken";

/**
 * The name goes into emails sent to the address typed: a person's name only, never a link, an
 * address or a phone number someone could slip into a "Locali" email to a stranger.
 */
const personName = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .refine((n) => !/https?:|www\.|@|\.[a-z]{2,}\b|\d{4,}/i.test(n));
const contact = z.object({ name: personName, email: z.email() });

/**
 * A visitor books without an account: the account is created for them (no password), with the
 * driver details they typed, then the booking goes through createBooking like any other.
 *
 * - An address that already has an account is refused (emailTaken): booking in someone else's
 *   account without signing in would let anyone add rentals to it.
 * - The booking holds the car only until the visitor clicks the link emailed to them
 *   (guestBookingExpiry); that link also lets them choose their password. Clicking it clears the
 *   expiry (onPasswordReset, src/lib/auth.ts).
 * - A booking that fails (car taken, driver too young…) leaves no account behind.
 */
export async function createGuestBooking(
  input: {
    name: string;
    email: string;
    driver: DriverInput;
    vehicleId: string;
    period: { start: Date; end: Date };
    expectedTotalCents: number;
    terms: { termsVersion: string; termsAcceptedAt: Date; promoCode?: string | null };
  },
  locale: Locale,
  now: Date,
): Promise<CreateBookingResult | { ok: false; error: GuestBookingError }> {
  const parsed = contact.safeParse({ name: input.name, email: input.email.trim().toLowerCase() });
  if (!parsed.success) return { ok: false, error: "invalidContact" };
  const { name, email } = parsed.data;

  let userId: string;
  try {
    ({ id: userId } = await prisma.user.create({
      data: { name, email, locale },
      select: { id: true },
    }));
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "emailTaken" };
    }
    throw e;
  }

  await saveDriverDetails(userId, input.driver);
  const result = await createBooking(
    userId,
    input.vehicleId,
    input.period,
    input.expectedTotalCents,
    { ...input.terms, expiresAt: guestBookingExpiry(now, input.period.start) },
    locale,
    now,
  );
  if (!result.ok) {
    await prisma.user.delete({ where: { id: userId } });
    return result;
  }
  // The link to confirm the booking and choose a password (template picked in src/lib/auth.ts).
  await auth.api.requestPasswordReset({ body: { email, redirectTo: `/${locale}/reset-password` } });
  return result;
}
