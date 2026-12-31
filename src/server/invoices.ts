import "server-only";
import type { InvoiceKind, Prisma } from "@/generated/prisma/client";
import {
  agencyYear,
  buildCreditNoteContent,
  buildInvoiceContent,
  formatInvoiceNumber,
  parseInvoiceContent,
  type InvoiceContent,
} from "@/lib/invoice";
import { getLegalInfo } from "./legal-documents";
import type { PaymentMethod } from "@/lib/payment";
import { prisma } from "@/lib/prisma";
import { rentalDays } from "@/lib/rental-search";
import { repriceBooking } from "@/lib/booking-change";
import { rentalWithoutSeparateExtensions } from "@/lib/extension";
import { chargesTotalCents } from "@/lib/return-charges";

type Tx = Prisma.TransactionClient;

/**
 * Next number of the agency year, gapless: the counter row is incremented in the caller's
 * transaction, which holds its row lock until commit. A concurrent issuer waits on that lock
 * and reads the committed value; if the transaction rolls back, so does the increment, so no
 * number is ever lost or used twice. ON CONFLICT also covers two first invoices of a new year.
 */
async function nextInvoiceNumber(tx: Tx, now: Date): Promise<string> {
  const year = agencyYear(now);
  const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "InvoiceCounter" ("year", "last") VALUES (${year}, 1)
    ON CONFLICT ("year") DO UPDATE SET "last" = "InvoiceCounter"."last" + 1
    RETURNING "last"`;
  return formatInvoiceNumber(year, last);
}

/**
 * Publisher details and bank details in force at issue time (/admin/legal), frozen on the
 * document; the bank details are printed only when the invoice is still to pay.
 */
async function issuer(): Promise<Pick<InvoiceContent, "seller" | "bank">> {
  const info = await getLegalInfo();
  return {
    seller: {
      name: info.companyName,
      legalForm: info.legalForm,
      address: info.address,
      registration: info.registration,
      vatNumber: info.vatNumber,
      email: info.email,
      phone: info.phone,
    },
    bank: {
      beneficiary: info.bankBeneficiary,
      iban: info.bankIban,
      bic: info.bankBic,
      intermediaryBic: info.bankIntermediaryBic,
      reference: info.bankReference,
    },
  };
}

function amounts(content: InvoiceContent) {
  const { totalCents, netCents, vatCents, vatRateBp } = content;
  return { totalCents, netCents, vatCents, vatRateBp };
}

/**
 * Issues the invoice of a paid booking (staff confirmation for now, the Stripe webhook later),
 * inside the caller's transaction. Idempotent: returns the existing invoice if there is one
 * (the partial unique index Invoice_main_per_booking backs this up).
 *
 * `fromPayments` (a corrected invoice): paid only when the rental payments recorded cover its
 * total, on the date of the last one; otherwise issued unpaid, the balance to take at the counter.
 * Without it, the payment was just taken (paid now).
 */
export async function issueInvoice(
  tx: Tx,
  bookingId: string,
  now: Date,
  paymentMethod?: PaymentMethod,
  { fromPayments = false }: { fromPayments?: boolean } = {},
) {
  const existing = await tx.invoice.findFirst({
    where: { bookingId, kind: "INVOICE", extensionId: null, voidedAt: null },
  });
  if (existing) return existing;

  const booking = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: {
      reference: true,
      startAt: true,
      endAt: true,
      plannedEndAt: true,
      totalCents: true,
      dailyRateCents: true,
      deliveryFeeCents: true,
      options: { select: { name: true, description: true, dailyRateCents: true, unit: true } },
      deliveryKm: true,
      depositCents: true,
      discountCents: true,
      discountPercent: true,
      driverName: true,
      driverAddress: true,
      billedToPartner: true,
      serviceOrderNumber: true,
      partnerVehiclePlate: true,
      partnerRepairOrder: true,
      vehicle: { select: { brand: true, model: true, plate: true } },
      user: { select: { name: true, email: true } },
      extensions: {
        where: { status: "APPROVED", billedSeparately: true },
        select: {
          status: true,
          billedSeparately: true,
          extraCents: true,
          discountCents: true,
          previousEndAt: true,
        },
      },
      payments: { where: { extensionId: null }, select: { amountCents: true, paidAt: true } },
      charges: {
        select: { kind: true, quantity: true, amountCents: true },
        orderBy: { kind: "asc" },
      },
    },
  });
  // A courtesy car lent without an end (SAV) is invoiced at its reception, which sets the end.
  const endAt = booking.endAt;
  if (!endAt) throw new Error(`Booking ${bookingId} has no end yet: invoiced at its reception`);
  const driver = booking.driverName ?? booking.user.name;
  // Extensions decided after the first invoice have their own (issueExtensionInvoice): a
  // corrected rental invoice bills the rental only, never those days a second time.
  const own = rentalWithoutSeparateExtensions(booking, booking.extensions);
  // Early return (D36): the real dates when the price was recalculated on them, else the
  // period the total was agreed for.
  const billedEnd =
    own.endAt ??
    (booking.plannedEndAt &&
    repriceBooking(booking, { start: booking.startAt, end: endAt }).totalCents !==
      booking.totalCents
      ? booking.plannedEndAt
      : endAt);
  // Return fees (D59): their own lines, on top of the rental's total.
  const totalCents = own.totalCents + chargesTotalCents(booking.charges);
  const paidCents = booking.payments.reduce((sum, p) => sum + p.amountCents, 0);
  const lastPaidAt = booking.payments.reduce<Date | null>(
    (last, p) => (last === null || p.paidAt > last ? p.paidAt : last),
    null,
  );
  const paidAt = !fromPayments ? now : paidCents >= totalCents ? (lastPaidAt ?? now) : null;
  // Courtesy car (D34): the partner pays, its details as they are today are frozen on the invoice.
  const partner = booking.billedToPartner
    ? await tx.servicePartner.findUniqueOrThrow({ where: { id: 1 } })
    : null;
  const number = await nextInvoiceNumber(tx, now);
  const content = buildInvoiceContent({
    number,
    issuedAt: now,
    ...(await issuer()),
    // Driver snapshot taken at booking time: who rented, even if the profile changes later.
    buyer: partner
      ? {
          name: partner.companyName,
          email: partner.billingEmail,
          address: partner.address,
          vatNumber: partner.vatNumber,
        }
      : { name: driver, email: booking.user.email, address: booking.driverAddress },
    order: partner && {
      number: booking.serviceOrderNumber ?? "",
      driver,
      ...(booking.partnerVehiclePlate && { plate: booking.partnerVehiclePlate }),
      ...(booking.partnerRepairOrder && { repairOrder: booking.partnerRepairOrder }),
    },
    booking: { reference: booking.reference, startAt: booking.startAt, endAt: billedEnd },
    vehicle: booking.vehicle,
    days: rentalDays(booking.startAt, billedEnd),
    dailyRateCents: booking.dailyRateCents,
    discount:
      booking.discountPercent === null
        ? null
        : { percent: booking.discountPercent, amountCents: own.discountCents },
    delivery: { feeCents: booking.deliveryFeeCents, km: booking.deliveryKm },
    options: booking.options,
    charges: booking.charges,
    totalCents,
    paymentMethod,
    paidAt,
  });
  return tx.invoice.create({
    data: { number, kind: "INVOICE", bookingId, issuedAt: now, content, ...amounts(content) },
  });
}

/**
 * Cancels the booking's invoices with credit notes (an issued invoice is never edited or
 * deleted), inside the caller's transaction: the rental's and each separately billed extension's
 * (paid, extended, then cancelled before the keys were handed over). Returns the rental
 * invoice's credit note, null when the booking was never invoiced (cancelled while PENDING);
 * idempotent like issueInvoice.
 */
export async function issueCreditNote(tx: Tx, bookingId: string, now: Date) {
  const invoices = await tx.invoice.findMany({
    where: { bookingId, kind: "INVOICE" },
    include: { creditNote: true },
    orderBy: { issuedAt: "asc" },
  });
  let main = null;
  for (const invoice of invoices) {
    const note = invoice.creditNote ?? (await creditInvoice(tx, invoice, now));
    if (invoice.extensionId === null) main = note;
  }
  return main;
}

/**
 * Corrects the booking's rental invoice (D36): a credit note cancels it, and a new invoice is
 * issued from the booking as it is now (dates, price, driver), with the same payment method
 * (or `paymentMethod`, the balance just taken). Paid only if the payments cover the new total.
 * Inside the caller's transaction. Null when the booking has no current invoice.
 */
export async function reissueInvoice(
  tx: Tx,
  bookingId: string,
  now: Date,
  paymentMethod?: PaymentMethod,
) {
  const current = await tx.invoice.findFirst({
    where: { bookingId, kind: "INVOICE", extensionId: null, voidedAt: null },
  });
  if (!current) return null;
  const { payment } = parseInvoiceContent(current.content);
  const creditNote = await creditInvoice(tx, current, now);
  const invoice = await issueInvoice(tx, bookingId, now, paymentMethod ?? payment?.instrument, {
    fromPayments: true,
  });
  return { creditNote, invoice, previous: current };
}

async function creditInvoice(
  tx: Tx,
  invoice: { id: string; bookingId: string; content: Prisma.JsonValue },
  now: Date,
) {
  const number = await nextInvoiceNumber(tx, now);
  const content = buildCreditNoteContent(parseInvoiceContent(invoice.content), number, now);
  // Not the booking's invoice any more; its document stays exactly as issued.
  await tx.invoice.update({ where: { id: invoice.id }, data: { voidedAt: now } });
  return tx.invoice.create({
    data: {
      number,
      kind: "CREDIT_NOTE",
      bookingId: invoice.bookingId,
      creditedInvoiceId: invoice.id,
      issuedAt: now,
      content,
      ...amounts(content),
    },
  });
}

const listed = {
  id: true,
  number: true,
  kind: true,
  issuedAt: true,
  totalCents: true,
  netCents: true,
  vatCents: true,
  vatRateBp: true,
  content: true,
  booking: { select: { id: true, reference: true } },
} as const;

/**
 * Staff list and accounting export, newest first; `to` is exclusive. `q` matches the
 * number, the booking reference and the customer (account name/email, driver name).
 */
export function listInvoices(
  filter: { from?: Date; to?: Date; q?: string; kind?: InvoiceKind } = {},
  take?: number,
) {
  const { from, to, q, kind } = filter;
  const contains = { contains: q, mode: "insensitive" as const };
  return prisma.invoice.findMany({
    where: {
      issuedAt: { gte: from, lt: to },
      kind,
      ...(q && {
        OR: [
          { number: contains },
          { booking: { reference: contains } },
          { booking: { driverName: contains } },
          { booking: { user: { name: contains } } },
          { booking: { user: { email: contains } } },
        ],
      }),
    },
    select: listed,
    // Numbers sort as text ("F-2026-000010" > "F-2026-000009"): the series order.
    orderBy: { number: "desc" },
    take,
  });
}

/** One invoice, for staff (callers check requireAdmin()). */
export function getInvoice(invoiceId: string) {
  return prisma.invoice.findUnique({ where: { id: invoiceId }, select: listed });
}

/** One invoice of the user's own bookings; someone else's is null. userId from requireUser(). */
export function getCustomerInvoice(userId: string, invoiceId: string) {
  return prisma.invoice.findFirst({
    where: { id: invoiceId, booking: { userId, billedToPartner: false } },
    select: listed,
  });
}

/** Invoice and credit note of one booking, for links. Pass userId for the
 * customer: their own only, never a courtesy car's, which is the partner's (D76). */
export function listBookingInvoices(bookingId: string, userId?: string) {
  return prisma.invoice.findMany({
    where: {
      bookingId,
      ...(userId !== undefined && { booking: { userId, billedToPartner: false } }),
    },
    select: { id: true, number: true, kind: true },
    orderBy: { issuedAt: "asc" },
  });
}

/**
 * Invoice of the extra amount of an extension, paid after the car was collected: the added days
 * only, the period running from the previous return to the new one. Idempotent.
 */
export async function issueExtensionInvoice(
  tx: Tx,
  extensionId: string,
  now: Date,
  paymentMethod: PaymentMethod,
) {
  const existing = await tx.invoice.findUnique({ where: { extensionId } });
  if (existing) return existing;
  const ext = await tx.bookingExtension.findUniqueOrThrow({
    where: { id: extensionId },
    select: {
      bookingId: true,
      previousEndAt: true,
      newEndAt: true,
      extraDays: true,
      extraCents: true,
      discountCents: true,
      booking: {
        select: {
          reference: true,
          dailyRateCents: true,
          discountPercent: true,
          options: { select: { name: true, dailyRateCents: true, unit: true } },
          driverName: true,
          driverAddress: true,
          billedToPartner: true,
          serviceOrderNumber: true,
          partnerVehiclePlate: true,
          partnerRepairOrder: true,
          vehicle: { select: { brand: true, model: true, plate: true } },
          user: { select: { name: true, email: true } },
        },
      },
    },
  });
  const { booking } = ext;
  const driver = booking.driverName ?? booking.user.name;
  // A courtesy car kept longer (D34): the partner pays the extra days too.
  const partner = booking.billedToPartner
    ? await tx.servicePartner.findUniqueOrThrow({ where: { id: 1 } })
    : null;
  const number = await nextInvoiceNumber(tx, now);
  const content = buildInvoiceContent({
    number,
    issuedAt: now,
    ...(await issuer()),
    buyer: partner
      ? {
          name: partner.companyName,
          email: partner.billingEmail,
          address: partner.address,
          vatNumber: partner.vatNumber,
        }
      : { name: driver, email: booking.user.email, address: booking.driverAddress },
    order: partner && {
      number: booking.serviceOrderNumber ?? "",
      driver,
      // The three references of the order form on every partner invoice, extension included.
      ...(booking.partnerVehiclePlate && { plate: booking.partnerVehiclePlate }),
      ...(booking.partnerRepairOrder && { repairOrder: booking.partnerRepairOrder }),
    },
    booking: { reference: booking.reference, startAt: ext.previousEndAt, endAt: ext.newEndAt },
    vehicle: booking.vehicle,
    days: ext.extraDays,
    dailyRateCents: booking.dailyRateCents,
    discount:
      ext.discountCents > 0
        ? { percent: booking.discountPercent ?? 0, amountCents: ext.discountCents }
        : null,
    // The options run on the added days too (extensionPrice); a package (D54) was billed once
    // with the rental, never again.
    options: booking.options.filter((o) => o.unit !== "RENTAL"),
    totalCents: ext.extraCents,
    paymentMethod,
  });
  return tx.invoice.create({
    data: {
      number,
      kind: "INVOICE",
      bookingId: ext.bookingId,
      extensionId,
      issuedAt: now,
      content,
      ...amounts(content),
    },
  });
}

/**
 * An invoice of a courtesy car, for the after-sales partner opening it from its email (D34): only
 * invoices and credit notes of partner bookings, never a customer's. The caller checked the link.
 */
export function getPartnerInvoice(invoiceId: string) {
  return prisma.invoice.findFirst({
    where: { id: invoiceId, booking: { billedToPartner: true } },
    select: { content: true, bookingId: true },
  });
}

/** Any invoice's frozen content, for its signed email link (the caller checked the token). */
export function getInvoiceContent(invoiceId: string) {
  return prisma.invoice.findUnique({ where: { id: invoiceId }, select: { content: true } });
}
