import "server-only";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import type { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/routing";
import { buildContractContent, parseContractContent } from "@/lib/contract";
import { LEGAL_INFO } from "@/lib/legal-info";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";

// Rental contracts frozen at booking time (docs/legal.md section 4, src/lib/contract.ts).
// A contract is written once, in the same transaction as its booking, and never updated.

const MESSAGES = { fr, en } satisfies Record<Locale, unknown>;

/**
 * Freezes the contract of a booking just inserted in `tx` (createBooking). Runs inside the
 * booking transaction: if it fails, the booking is rolled back too.
 */
export async function createContract(
  tx: Prisma.TransactionClient,
  bookingId: string,
  locale: Locale,
) {
  const booking = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: {
      reference: true,
      startAt: true,
      endAt: true,
      dailyRateCents: true,
      discountCents: true,
      discountPercent: true,
      totalCents: true,
      depositCents: true,
      driverName: true,
      driverBirthDate: true,
      driverAddress: true,
      driverLicenseNumber: true,
      termsVersion: true,
      termsAcceptedAt: true,
      createdByStaffName: true,
      vehicle: {
        select: {
          brand: true,
          model: true,
          year: true,
          plate: true,
          category: true,
          fuel: true,
          transmission: true,
          seats: true,
        },
      },
      user: { select: { name: true, email: true } },
    },
  });
  const { vehicle, user, ...rest } = booking;
  const content = buildContractContent({
    locale,
    messages: MESSAGES[locale],
    terms: TERMS,
    seller: LEGAL_INFO,
    booking: rest,
    vehicle,
    customer: user,
  });
  return tx.rentalContract.create({
    data: { bookingId, locale, content },
    select: { id: true },
  });
}

const contractView = {
  id: true,
  reference: true,
  contract: { select: { locale: true, content: true, createdAt: true } },
  // The contract is never rewritten: an offer accepted after the order is an amendment.
  discountRequests: {
    where: { status: "APPROVED" },
    select: { percent: true, totalCents: true, previousTotalCents: true, decidedAt: true },
    orderBy: { decidedAt: "asc" },
  },
} as const;

type ContractView = Prisma.BookingGetPayload<{ select: typeof contractView }>;

function toView(booking: ContractView | null) {
  if (!booking) return null;
  const { contract, ...rest } = booking;
  return {
    ...rest,
    // null: booking made before contracts were archived (or unreadable schema).
    contract: contract && {
      locale: contract.locale,
      createdAt: contract.createdAt,
      content: parseContractContent(contract.content),
    },
  };
}

/**
 * The customer's contract for one of their bookings. Callers pass the id from requireUser():
 * someone else's booking returns null (404). The booking may exist without a contract.
 */
export async function getCustomerContract(userId: string, bookingId: string) {
  return toView(
    await prisma.booking.findFirst({ where: { id: bookingId, userId }, select: contractView }),
  );
}

/** Staff view of any booking's contract (caller has run requireAdmin()). */
export async function getContract(bookingId: string) {
  return toView(
    await prisma.booking.findUnique({ where: { id: bookingId }, select: contractView }),
  );
}

/** A booking with its contract, as the contract pages render it. */
export type ContractFile = NonNullable<Awaited<ReturnType<typeof getContract>>>;
