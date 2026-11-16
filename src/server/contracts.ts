import "server-only";
import { createHash } from "node:crypto";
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
      youngDriver: true,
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
          insurerName: true,
          insurancePolicyNumber: true,
          insuranceExcessCents: true,
        },
      },
      user: { select: { name: true, email: true } },
    },
  });
  const {
    vehicle: { insurerName, insurancePolicyNumber, insuranceExcessCents, ...vehicle },
    user,
    ...rest
  } = booking;
  const content = buildContractContent({
    locale,
    messages: MESSAGES[locale],
    terms: TERMS,
    seller: LEGAL_INFO,
    booking: rest,
    vehicle,
    insurance: { insurerName, insurancePolicyNumber, insuranceExcessCents },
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
  status: true,
  contract: {
    select: {
      id: true,
      locale: true,
      content: true,
      createdAt: true,
      signatures: {
        select: { role: true, signerName: true, signedAt: true, digest: true },
        orderBy: { signedAt: "asc" },
      },
    },
  },
  // The contract is never rewritten: an offer accepted after the order is an amendment.
  extensions: {
    where: { status: "APPROVED" },
    select: { newEndAt: true, extraCents: true, totalCents: true, decidedAt: true },
    orderBy: { decidedAt: "asc" },
  },
  discountRequests: {
    where: { status: "APPROVED" },
    select: { percent: true, totalCents: true, previousTotalCents: true, decidedAt: true },
    orderBy: { decidedAt: "asc" },
  },
} as const;

type ContractView = Prisma.BookingGetPayload<{ select: typeof contractView }>;

type SignedTerms = {
  content: unknown;
  amendments: { percent: number; totalCents: number; decidedAt: Date | null }[];
  extensions: { newEndAt: Date; extraCents: number; totalCents: number; decidedAt: Date | null }[];
};

/** What a signature covers: the frozen content and the amendments known when signing. */
function contractDigest({ content, amendments, extensions }: SignedTerms): string {
  // Extensions only when there are some: signatures made before they existed stay valid.
  const signed =
    extensions.length > 0 ? { content, amendments, extensions } : { content, amendments };
  return createHash("sha256").update(JSON.stringify(signed)).digest("hex");
}

/** A signature counts only for the document as it stands now. */
export type SignatureView = { signerName: string; signedAt: Date };

function toView(booking: ContractView | null) {
  if (!booking) return null;
  const { contract, ...rest } = booking;
  const digest =
    contract &&
    contractDigest({
      content: contract.content,
      amendments: booking.discountRequests,
      extensions: booking.extensions,
    });
  const current = (role: "CUSTOMER" | "AGENCY"): SignatureView | null =>
    contract?.signatures.findLast((s) => s.role === role && s.digest === digest) ?? null;
  return {
    ...rest,
    canSign: contract !== null && (rest.status === "PENDING" || rest.status === "CONFIRMED"),
    /** Fingerprint of the document as displayed: the sign forms send it back. */
    digest,
    signatures: { customer: current("CUSTOMER"), agency: current("AGENCY") },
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

/** Where a signature came from: part of the proof. Kept as long as the contract. */
export function signatureContext(headers: Headers) {
  return {
    ipAddress: headers.get("x-forwarded-for")?.split(",")[0].trim() ?? null,
    userAgent: headers.get("user-agent")?.slice(0, 300) ?? null,
  };
}

/**
 * Records a signature of the document as it stands now. `ownerId` limits it to the customer's own
 * booking. Signing twice the same document changes nothing. `shownDigest` is the fingerprint of
 * the page the signer read: an amendment approved meanwhile makes it stale ("changed"), so nobody
 * signs terms they have not seen.
 */
export async function signContract(
  bookingId: string,
  signer: { role: "CUSTOMER" | "AGENCY"; signerId: string; signerName: string; ownerId?: string },
  shownDigest: string,
  context: { ipAddress: string | null; userAgent: string | null },
  now: Date,
): Promise<"signed" | "changed" | "unavailable"> {
  const { role, signerId, signerName, ownerId } = signer;
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, ...(ownerId !== undefined && { userId: ownerId }) },
    select: contractView,
  });
  const view = toView(booking);
  if (!booking?.contract || !view?.canSign || !view.digest) return "unavailable";
  if (view.digest !== shownDigest) return "changed";
  if (view.signatures[role === "CUSTOMER" ? "customer" : "agency"]) return "signed";
  // A second click racing the first hits the unique (contractId, role, digest): nothing added.
  await prisma.contractSignature.createMany({
    skipDuplicates: true,
    data: {
      contractId: booking.contract.id,
      role,
      signerId,
      signerName,
      signedAt: now,
      ...context,
      digest: view.digest,
    },
  });
  return "signed";
}

/** A booking with its contract, as the contract pages render it. */
export type ContractFile = NonNullable<Awaited<ReturnType<typeof getContract>>>;

/**
 * Among the customer's bookings `bookingIds`, those whose current contract they still have to
 * sign (lists and dashboard). Filtered by the session's user id, like getCustomerContract.
 */
export async function contractsToSign(userId: string, bookingIds: string[]): Promise<Set<string>> {
  const files = await Promise.all(bookingIds.map((id) => getCustomerContract(userId, id)));
  return new Set(
    files.flatMap((f) => (f?.contract && f.canSign && !f.signatures.customer ? [f.id] : [])),
  );
}
