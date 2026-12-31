import "server-only";
import { AGENCY } from "@/lib/agency";
import { createHash } from "node:crypto";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import type { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/routing";
import { forwardedClientIp } from "@/lib/client-ip";
import { buildContractContent, formatContractNumber, parseContractContent } from "@/lib/contract";
import { parseAmendmentContent, type AmendmentContent } from "@/lib/contract-amendment";
import { env } from "@/lib/env";
import { agencyYear } from "@/lib/invoice";
import { prisma } from "@/lib/prisma";
import { rentalPlaces } from "@/lib/rental-places";
import { logAudit } from "./audit";
import { getDocumentTemplateAt } from "./document-templates";
import { getCurrentTerms, getLegalInfo } from "./legal-documents";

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
  /** Places typed by staff at creation; absent: the agency for both. */
  places?: { pickup: string | null; dropoff: string | null },
) {
  const booking = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: {
      reference: true,
      createdAt: true,
      startAt: true,
      endAt: true,
      dailyRateCents: true,
      deliveryFeeCents: true,
      options: { select: { name: true, description: true, dailyRateCents: true, unit: true } },
      deliveryKm: true,
      discountCents: true,
      discountPercent: true,
      totalCents: true,
      depositCents: true,
      youngDriver: true,
      driverName: true,
      driverBirthDate: true,
      driverAddress: true,
      driverLicenseNumber: true,
      driverIdNumber: true,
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
      user: { select: { name: true, email: true, phone: true } },
    },
  });
  const {
    vehicle: { insurerName, insurancePolicyNumber, insuranceExcessCents, ...vehicle },
    user,
    createdAt,
    ...rest
  } = booking;
  // Read outside the booking's rows: published texts, the same for every booking.
  // The document template in force (D61): its contract texts and clauses are copied into the
  // contract, so the signature covers them. Read through `tx`, with the booking.
  const [terms, seller, template] = await Promise.all([
    getCurrentTerms(),
    getLegalInfo(),
    getDocumentTemplateAt(new Date(), tx),
  ]);
  const content = buildContractContent({
    locale,
    messages: MESSAGES[locale],
    terms: { ...terms, sections: terms.sections[locale] },
    seller,
    booking: rest,
    vehicle,
    insurance: { insurerName, insurancePolicyNumber, insuranceExcessCents },
    customer: user,
    agencyAddress: AGENCY.address,
    places,
    custom: {
      templateVersion: template.version,
      intro: template.content.contractIntro[locale],
      closing: template.content.contractClosing[locale],
      clauses: template.content.clauses[locale],
    },
  });
  const number = await nextContractNumber(tx, createdAt);
  return tx.rentalContract.create({
    data: { number, bookingId, locale, content },
    select: { id: true, number: true },
  });
}

/**
 * Next number of the agency year of the booking, gapless: same row-lock pattern as invoices
 * (nextInvoiceNumber). The booking transaction holds the counter row until commit; a rollback
 * gives the number back.
 */
async function nextContractNumber(tx: Prisma.TransactionClient, at: Date): Promise<string> {
  const year = agencyYear(at);
  const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "ContractCounter" ("year", "last") VALUES (${year}, 1)
    ON CONFLICT ("year") DO UPDATE SET "last" = "ContractCounter"."last" + 1
    RETURNING "last"`;
  return formatContractNumber(year, last);
}

const contractView = {
  id: true,
  reference: true,
  // Courtesy car: the contract is shown without any price (D82). Not part of the digest.
  billedToPartner: true,
  status: true,
  contract: {
    select: {
      id: true,
      number: true,
      locale: true,
      content: true,
      createdAt: true,
      signatures: {
        select: {
          role: true,
          signerName: true,
          signedAt: true,
          digest: true,
          drawing: true,
          witnessName: true,
        },
        orderBy: { signedAt: "asc" },
      },
      amendments: {
        select: { number: true, content: true, createdAt: true, createdByName: true },
        orderBy: { number: "asc" },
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
  /** ContractAmendment rows: added driver, places, clause. */
  changes: { number: number; content: unknown; createdAt: Date }[];
};

/** What a signature covers: the frozen content and the amendments known when signing. */
function contractDigest({ content, amendments, extensions, changes }: SignedTerms): string {
  // Extensions and changes only when there are some: signatures made before they existed stay
  // valid.
  const signed = {
    content,
    amendments,
    ...(extensions.length > 0 && { extensions }),
    ...(changes.length > 0 && { changes }),
  };
  return createHash("sha256").update(JSON.stringify(signed)).digest("hex");
}

/** A signature counts only for the document as it stands now. */
export type SignatureView = {
  signerName: string;
  signedAt: Date;
  drawing: string | null;
  witnessName: string | null;
};

function toView(booking: ContractView | null) {
  if (!booking) return null;
  const { contract, ...rest } = booking;
  const digest =
    contract &&
    contractDigest({
      content: contract.content,
      amendments: booking.discountRequests,
      extensions: booking.extensions,
      changes: contract.amendments.map(({ number, content, createdAt }) => ({
        number,
        content,
        createdAt,
      })),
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
      number: contract.number,
      locale: contract.locale,
      amendments: contract.amendments.map((a) => ({
        number: a.number,
        createdAt: a.createdAt,
        createdByName: a.createdByName,
        content: parseAmendmentContent(a.content),
      })),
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
    ipAddress: forwardedClientIp(headers.get("x-forwarded-for"), env.TRUSTED_PROXY_HOPS),
    userAgent: headers.get("user-agent")?.slice(0, 300) ?? null,
  };
}

/**
 * Records a signature of the document as it stands now. `ownerId` limits it to the customer's own
 * booking. Signing twice the same document changes nothing. `shownDigest` is the fingerprint of
 * the page the signer read: an amendment approved meanwhile makes it stale ("changed"), so nobody
 * signs terms they have not seen. "completed": this signature is the second one on this version.
 */
export async function signContract(
  bookingId: string,
  signer: {
    role: "CUSTOMER" | "AGENCY";
    signerId: string;
    signerName: string;
    ownerId?: string;
    /** Drawn signature, checked by parseDrawing (src/lib/signature-drawing.ts). */
    drawing: string;
    /** Signed on site: the staff member who handed over the device. */
    witnessName?: string;
  },
  shownDigest: string,
  context: { ipAddress: string | null; userAgent: string | null },
  now: Date,
): Promise<"signed" | "completed" | "changed" | "unavailable"> {
  const { role, signerId, signerName, ownerId, drawing, witnessName } = signer;
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, ...(ownerId !== undefined && { userId: ownerId }) },
    select: contractView,
  });
  const view = toView(booking);
  if (!booking?.contract || !view?.canSign || !view.digest) return "unavailable";
  if (view.digest !== shownDigest) return "changed";
  if (view.signatures[role === "CUSTOMER" ? "customer" : "agency"]) return "signed";
  // A second click racing the first hits the unique (contractId, role, digest): nothing added.
  const { count } = await prisma.contractSignature.createMany({
    skipDuplicates: true,
    data: {
      contractId: booking.contract.id,
      role,
      signerId,
      signerName,
      drawing,
      witnessName: witnessName ?? null,
      signedAt: now,
      ...context,
      digest: view.digest,
    },
  });
  // This signature completed the document (the other side signed the same version): "completed",
  // once only (the racing click added nothing), so the signed contract is emailed once (D61).
  const other = view.signatures[role === "CUSTOMER" ? "agency" : "customer"];
  return count === 1 && other ? "completed" : "signed";
}

export type AmendContractResult = "amended" | "unavailable";

/**
 * Adds an amendment to the contract of a booking still open (pending or confirmed). Numbered
 * after the last one; the unique (contractId, number) settles two staff adding one at once. The
 * signatures no longer cover the document: both sides sign again. Audit line in the transaction.
 */
export async function amendContract(
  bookingId: string,
  actor: { id: string; name: string },
  content: AmendmentContent,
): Promise<AmendContractResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await prisma.$transaction((tx) => addAmendment(tx, bookingId, actor, content));
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002" || attempt === 1) throw e;
    }
  }
  return "unavailable";
}

/** The amendment itself, inside the caller's transaction (also used by rescheduleBooking). */
export async function addAmendment(
  tx: Prisma.TransactionClient,
  bookingId: string,
  actor: { id: string; name: string },
  content: AmendmentContent,
): Promise<AmendContractResult> {
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    select: {
      status: true,
      contract: {
        select: {
          id: true,
          amendments: { select: { number: true }, orderBy: { number: "desc" }, take: 1 },
        },
      },
    },
  });
  const contract = booking?.contract;
  if (!contract || (booking.status !== "PENDING" && booking.status !== "CONFIRMED")) {
    return "unavailable";
  }
  const number = (contract.amendments[0]?.number ?? 0) + 1;
  await tx.contractAmendment.create({
    data: {
      contractId: contract.id,
      number,
      content,
      createdById: actor.id,
      createdByName: actor.name,
    },
  });
  await logAudit(
    actor,
    {
      action: "contract.amend",
      targetType: "booking",
      targetId: bookingId,
      // Which parts changed, never the driver's documents (AuditLog.details rule).
      details: {
        number,
        fields: (Object.keys(content) as (keyof AmendmentContent)[]).filter((k) => content[k]),
      },
    },
    tx,
  );
  return "amended" as const;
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

/**
 * Where the rental starts and ends (rentalPlaces): the agency, or the places set by the contract's
 * amendments. Callers have checked who may see the booking (staff, or its customer).
 */
export async function getRentalPlaces(bookingId: string) {
  const [contract, amendments] = await Promise.all([
    prisma.rentalContract.findUnique({ where: { bookingId }, select: { content: true } }),
    prisma.contractAmendment.findMany({
      where: { contract: { bookingId } },
      select: { number: true, content: true },
    }),
  ]);
  // The places frozen on the contract (typed at creation), then any amendment that changed one.
  const frozen = (
    contract?.content as { places?: { pickup?: string | null; return?: string | null } } | null
  )?.places;
  return rentalPlaces(amendments, {
    pickup: frozen?.pickup ?? AGENCY.address,
    dropoff: frozen?.return ?? AGENCY.address,
  });
}

/** Who signs for the customer, and whether a link can reach them by email (staff pages). */
export async function contractCustomer(bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { user: { select: { name: true, email: true } } },
  });
  return booking && { name: booking.user.name, email: booking.user.email };
}
