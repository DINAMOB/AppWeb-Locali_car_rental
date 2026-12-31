import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { isBookingOverlap } from "@/lib/booking-errors";
import { agencyDay, calendarDay } from "@/lib/driver";
import {
  checkNewEnd,
  extensionPrice,
  extensionWithinOnlineLimits,
  isExtendable,
  type ExtensionError,
} from "@/lib/extension";
import { createTranslator } from "next-intl";
import type Stripe from "stripe";
import type { Locale } from "@/i18n/routing";
import { extensionCheckoutParams } from "@/lib/deposit";
import { env } from "@/lib/env";
import { inspectionCovers } from "@/lib/maintenance";
import { prisma } from "@/lib/prisma";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { hasAppointmentOverlap, lockVehicle } from "./appointments";
import type { CounterPayment } from "./bookings";
import { issueExtensionInvoice } from "./invoices";
import { getStripe } from "./stripe";
import { isVehicleFree } from "./vehicles";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

const MESSAGES = { fr, en } satisfies Record<Locale, unknown>;

// Extending a rental (src/lib/extension.ts). The database decides availability, as for a new
// booking: moving endAt is an update that Booking_no_overlap checks (error 23P01), and the
// vehicle row lock covers appointments, which live in another table.

type Tx = Prisma.TransactionClient;
type Result = { ok: true } | { ok: false; error: ExtensionError | "statusChanged" };

const bookingFields = {
  id: true,
  status: true,
  startAt: true,
  endAt: true,
  vehicleId: true,
  dailyRateCents: true,
  discountPercent: true,
  totalCents: true,
  billedToPartner: true,
  options: { select: { dailyRateCents: true, unit: true } },
  user: { select: { licenseExpiresOn: true } },
  vehicle: { select: { inService: true, technicalInspectionDueOn: true } },
  inspections: { select: { kind: true } },
  extensions: { where: { status: "REQUESTED" }, select: { id: true } },
} as const;

type BookingRow = Prisma.BookingGetPayload<{ select: typeof bookingFields }>;
/** A booking with a planned return: a courtesy car lent without an end (SAV) is never extended. */
type Dated = BookingRow & { endAt: Date };
const dated = (b: BookingRow | null): b is Dated => b !== null && b.endAt !== null;

const extendable = (b: Dated) => ({
  ...b,
  returned: b.inspections.some((i) => i.kind === "RETURN"),
});

/** Where the extension stands before anyone decides: a refusal here is shown right away. */
async function precheck(
  b: Dated,
  newEnd: Date,
  now: Date,
  options?: { allowPast?: boolean },
): Promise<Result> {
  const booking = extendable(b);
  if (!isExtendable(booking)) return { ok: false, error: "extensionClosed" };
  if (b.extensions.length > 0) return { ok: false, error: "extensionPending" };
  const error = checkNewEnd(booking, newEnd, now, options);
  if (error) return { ok: false, error };
  if (!(await isVehicleFree(b.vehicleId, { start: b.endAt, end: newEnd }, b.id))) {
    return { ok: false, error: "extensionUnavailable" };
  }
  return { ok: true };
}

/**
 * Moves the return. Conditional on the end and total read, so two decisions cannot both apply.
 * Already invoiced (the car was collected): the extra amount gets its own payment and invoice.
 */
async function apply(
  tx: Tx,
  b: Dated,
  newEnd: Date,
  decide: (extension: {
    price: ReturnType<typeof extensionPrice>;
    billedSeparately: boolean;
  }) => Promise<void>,
): Promise<Result> {
  // The booking first, then its car (as rescheduleBooking does): a payment or a change of car at
  // the same moment is committed before the invoice and the booking are read below.
  await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${b.id}::uuid FOR UPDATE`;
  await lockVehicle(tx, b.vehicleId);
  if (await hasAppointmentOverlap(tx, b.vehicleId, b.endAt, newEnd)) {
    return { ok: false, error: "extensionUnavailable" };
  }
  const price = extensionPrice(extendable(b), newEnd);
  const invoiced = await tx.invoice.count({
    where: { bookingId: b.id, kind: "INVOICE", extensionId: null, voidedAt: null },
  });
  const { count } = await tx.booking.updateMany({
    where: {
      id: b.id,
      vehicleId: b.vehicleId, // the car whose appointments were checked
      endAt: b.endAt,
      totalCents: b.totalCents,
      status: { in: ["PENDING", "CONFIRMED"] },
      inspections: { none: { kind: "RETURN" } },
    },
    data: {
      endAt: newEnd,
      totalCents: price.totalCents,
      discountCents: { increment: price.discountCents },
    },
  });
  if (count !== 1) return { ok: false, error: "statusChanged" };
  await decide({ price, billedSeparately: invoiced > 0 && price.extraCents > 0 });
  return { ok: true };
}

/** 23P01 inside the transaction: another booking holds the car on the added days. */
async function inTransaction(run: (tx: Tx) => Promise<Result>): Promise<Result> {
  try {
    return await prisma.$transaction(run);
  } catch (e) {
    if (isBookingOverlap(e)) return { ok: false, error: "extensionUnavailable" };
    throw e;
  }
}

/**
 * Licence valid until the new return, as for an order, and technical inspection too once the car
 * is out (before, the handover checks it).
 */
function papersCover(b: Dated, newEnd: Date): boolean {
  const lastDay = agencyDay(newEnd);
  const { licenseExpiresOn } = b.user;
  if (licenseExpiresOn && calendarDay(licenseExpiresOn) < lastDay) return false;
  const out = b.inspections.some((i) => i.kind === "PICKUP");
  return !out || inspectionCovers(b.vehicle.technicalInspectionDueOn, lastDay);
}

/**
 * The customer asks; accepted at once (`approved`) when the policy allows it and the rental stays
 * within the online limits, otherwise staff decides. userId from requireUser(): someone else's
 * booking is refused.
 */
export async function requestExtension(
  userId: string,
  bookingId: string,
  newEnd: Date,
  now: Date,
): Promise<Result & { approved?: boolean }> {
  const b = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: bookingFields,
  });
  if (!dated(b)) return { ok: false, error: "extensionClosed" };
  // A courtesy car (SAV): the partner pays the added days, only the agency extends it (D34).
  if (b.billedToPartner) return { ok: false, error: "extensionClosed" };
  // The customer asks before the planned return; after it, the car is late: staff handles it.
  if (now >= b.endAt) return { ok: false, error: "extensionClosed" };
  const check = await precheck(b, newEnd, now);
  if (!check.ok) return check;
  // Beyond the online limits (length, horizon), a request staff answers: an account must not be
  // able to hold a car for months on its own (audit 2026-12-16, securite-2).
  // A car the agency put on hold (theft, breakdown, garage) is never kept longer on its own.
  if (
    RENTAL_POLICY.autoApproveExtensions &&
    b.vehicle.inService &&
    extensionWithinOnlineLimits(b, newEnd, now) &&
    papersCover(b, newEnd)
  ) {
    const result = await inTransaction((tx) =>
      apply(tx, b, newEnd, async ({ price, billedSeparately }) => {
        await tx.bookingExtension.create({
          data: {
            bookingId,
            previousEndAt: b.endAt,
            newEndAt: newEnd,
            ...price,
            previousTotalCents: b.totalCents,
            status: "APPROVED",
            billedSeparately,
            decidedAt: now,
          },
        });
      }),
    );
    return result.ok ? { ok: true, approved: true } : result;
  }
  const price = extensionPrice(extendable(b), newEnd);
  try {
    await prisma.bookingExtension.create({
      data: {
        bookingId,
        previousEndAt: b.endAt,
        newEndAt: newEnd,
        ...price,
        previousTotalCents: b.totalCents,
        status: "REQUESTED",
      },
    });
  } catch (e) {
    // BookingExtension_one_request: a double click, or a request sent from another tab.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "extensionPending" };
    }
    throw e;
  }
  return { ok: true };
}

/** Staff extends directly (phone, counter, late return), approved at once. */
export async function extendByStaff(
  bookingId: string,
  newEnd: Date,
  staffName: string,
  now: Date,
): Promise<Result> {
  const b = await prisma.booking.findUnique({ where: { id: bookingId }, select: bookingFields });
  if (!dated(b)) return { ok: false, error: "extensionClosed" };
  // Staff may regularise a late return: the new end, like the planned one, may already be past.
  const check = await precheck(b, newEnd, now, { allowPast: true });
  if (!check.ok) return check;
  return inTransaction((tx) =>
    apply(tx, b, newEnd, async ({ price, billedSeparately }) => {
      await tx.bookingExtension.create({
        data: {
          bookingId,
          previousEndAt: b.endAt,
          newEndAt: newEnd,
          ...price,
          previousTotalCents: b.totalCents,
          status: "APPROVED",
          requestedByStaff: true,
          billedSeparately,
          decidedAt: now,
          decidedByName: staffName,
        },
      });
    }),
  );
}

/** Staff answers a request. Accepting moves the return; the price is the one the customer saw. */
export async function decideExtension(
  extensionId: string,
  approve: boolean,
  staffName: string,
  now: Date,
): Promise<Result & { bookingId?: string }> {
  const request = await prisma.bookingExtension.findFirst({
    where: { id: extensionId, status: "REQUESTED" },
    select: { bookingId: true, previousEndAt: true, newEndAt: true, previousTotalCents: true },
  });
  if (!request) return { ok: false, error: "statusChanged" };
  const decided = { decidedAt: now, decidedByName: staffName };
  if (!approve) {
    const { count } = await prisma.bookingExtension.updateMany({
      where: { id: extensionId, status: "REQUESTED" },
      data: { status: "REJECTED", ...decided },
    });
    return count === 1
      ? { ok: true, bookingId: request.bookingId }
      : { ok: false, error: "statusChanged" };
  }
  const b = await prisma.booking.findUnique({
    where: { id: request.bookingId },
    select: bookingFields,
  });
  // The booking changed since the request (another extension, a new price): ask again.
  if (
    !dated(b) ||
    b.endAt.getTime() !== request.previousEndAt.getTime() ||
    b.totalCents !== request.previousTotalCents
  ) {
    return { ok: false, error: "statusChanged" };
  }
  const result = await inTransaction((tx) =>
    apply(tx, b, request.newEndAt, async ({ billedSeparately }) => {
      const { count } = await tx.bookingExtension.updateMany({
        where: { id: extensionId, status: "REQUESTED" },
        data: { status: "APPROVED", billedSeparately, ...decided },
      });
      if (count !== 1) throw new Error("Extension decided concurrently");
    }),
  );
  return result.ok ? { ok: true, bookingId: request.bookingId } : result;
}

/** Still to pay, on a rental still on (never a cancelled one). Read under the booking's lock. */
const extensionPayable = async (tx: Tx, extensionId: string) =>
  (await tx.bookingExtension.count({
    where: {
      id: extensionId,
      status: "APPROVED",
      invoice: { is: null },
      booking: { status: "CONFIRMED" },
    },
  })) === 1;

/**
 * Staff withdraws the last extension, billed apart and never paid (asked by mistake, car back
 * early): end, total and discount go back, so the return no longer waits for its payment.
 */
export async function withdrawExtension(
  extensionId: string,
  staffName: string,
  now: Date,
): Promise<{ ok: true; bookingId: string } | { ok: false; error: "statusChanged" }> {
  return prisma.$transaction(async (tx) => {
    const ext = await tx.bookingExtension.findUnique({ where: { id: extensionId } });
    if (!ext) return { ok: false as const, error: "statusChanged" as const };
    // A payment being recorded waits here, or its invoice is seen below.
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${ext.bookingId}::uuid FOR UPDATE`;
    const { count } = await tx.bookingExtension.updateMany({
      where: {
        id: extensionId,
        status: "APPROVED",
        billedSeparately: true,
        invoice: { is: null },
        // The last one only: the booking still ends when it says.
        booking: { status: "CONFIRMED", endAt: ext.newEndAt },
      },
      data: { status: "REJECTED", decidedAt: now, decidedByName: staffName },
    });
    if (count !== 1) return { ok: false as const, error: "statusChanged" as const };
    await tx.booking.update({
      where: { id: ext.bookingId },
      data: {
        endAt: ext.previousEndAt,
        totalCents: { decrement: ext.extraCents },
        discountCents: { decrement: ext.discountCents },
      },
    });
    return { ok: true as const, bookingId: ext.bookingId };
  });
}

/** Staff takes the extra amount of an extension decided after the car was collected. */
export async function recordExtensionPayment(
  extensionId: string,
  payment: CounterPayment,
  now: Date,
): Promise<
  { ok: true; reference: string; bookingId: string } | { ok: false; error: "paymentNotDue" }
> {
  return prisma.$transaction(async (tx) => {
    const ext = await tx.bookingExtension.findFirst({
      where: { id: extensionId, status: "APPROVED", billedSeparately: true },
      select: { bookingId: true, extraCents: true, booking: { select: { reference: true } } },
    });
    if (!ext) return { ok: false as const, error: "paymentNotDue" as const };
    // A double click waits here, then finds the invoice and stops.
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${ext.bookingId}::uuid FOR UPDATE`;
    if (!(await extensionPayable(tx, extensionId))) {
      return { ok: false as const, error: "paymentNotDue" as const };
    }
    await tx.payment.create({
      data: {
        ...payment,
        bookingId: ext.bookingId,
        extensionId,
        amountCents: ext.extraCents,
        paidAt: now,
      },
    });
    await issueExtensionInvoice(tx, extensionId, now, payment.method);
    return { ok: true as const, reference: ext.booking.reference, bookingId: ext.bookingId };
  });
}

const extensionView = {
  id: true,
  status: true,
  previousEndAt: true,
  newEndAt: true,
  extraDays: true,
  extraCents: true,
  totalCents: true,
  requestedByStaff: true,
  billedSeparately: true,
  createdAt: true,
  decidedAt: true,
  decidedByName: true,
  invoice: { select: { id: true } },
} as const;

/** Extensions of a booking whose access the caller has checked. */
export function listBookingExtensions(bookingId: string) {
  return prisma.bookingExtension.findMany({
    where: { bookingId },
    select: extensionView,
    orderBy: { createdAt: "asc" },
  });
}

/** An extension of the customer's own bookings still to pay online. userId from requireUser(). */
function unpaidExtension(userId: string, extensionId: string) {
  return prisma.bookingExtension.findFirst({
    where: {
      id: extensionId,
      status: "APPROVED",
      billedSeparately: true,
      invoice: { is: null },
      booking: { userId, status: { in: ["CONFIRMED"] } },
    },
    select: {
      bookingId: true,
      extraCents: true,
      booking: { select: { reference: true, user: { select: { email: true } } } },
    },
  });
}

/** Stripe page where the customer pays the extra amount. Null: nothing to pay, or no Stripe. */
export async function startExtensionPayment(
  userId: string,
  extensionId: string,
  locale: Locale,
): Promise<string | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const ext = await unpaidExtension(userId, extensionId);
  if (!ext) return null;
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "Booking.extension",
  });
  const page = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}/account/bookings/${ext.bookingId}`;
  const session = await stripe.checkout.sessions.create(
    extensionCheckoutParams({
      bookingId: ext.bookingId,
      extensionId,
      reference: ext.booking.reference,
      label: t("stripeLabel", { reference: ext.booking.reference }),
      amountCents: ext.extraCents,
      email: ext.booking.user.email,
      locale,
      successUrl: `${page}?payment=done`,
      cancelUrl: page,
    }),
  );
  return session.url;
}

/**
 * Stripe took the extra amount: payment and invoice, once. A replayed event finds its payment
 * (unique PaymentIntent) and stops. A second payment for the same extension (two tabs) or a wrong
 * amount is refunded: the customer never pays twice.
 */
export async function recordOnlineExtensionPayment(
  intent: { id: string; amount_received: number; metadata: Record<string, string> | null },
  stripe: Stripe,
  now: Date,
) {
  const extensionId = intent.metadata?.extensionId;
  if (!extensionId) return;
  if (await prisma.payment.findUnique({ where: { stripePaymentIntentId: intent.id } })) return;
  const recorded = await prisma.$transaction(async (tx) => {
    const ext = await tx.bookingExtension.findFirst({
      where: { id: extensionId, status: "APPROVED", billedSeparately: true },
      select: { bookingId: true, extraCents: true },
    });
    if (!ext || ext.extraCents !== intent.amount_received) return false;
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${ext.bookingId}::uuid FOR UPDATE`;
    if (!(await extensionPayable(tx, extensionId))) return false;
    await tx.payment.create({
      data: {
        bookingId: ext.bookingId,
        extensionId,
        method: "ONLINE",
        amountCents: intent.amount_received,
        paidAt: now,
        recordedByName: "Stripe",
        stripePaymentIntentId: intent.id,
      },
    });
    await issueExtensionInvoice(tx, extensionId, now, "ONLINE");
    return true;
  });
  if (recorded) return;
  // The same event delivered twice at once: the other delivery recorded this very payment.
  if (await prisma.payment.findUnique({ where: { stripePaymentIntentId: intent.id } })) return;
  await stripe.refunds.create({ payment_intent: intent.id });
}

/** Requests waiting for staff (caller has run requireAdmin()). */
export function listPendingExtensions() {
  return prisma.bookingExtension.findMany({
    where: { status: "REQUESTED", booking: { status: { in: ["PENDING", "CONFIRMED"] } } },
    select: {
      ...extensionView,
      booking: {
        select: {
          id: true,
          reference: true,
          user: { select: { name: true, phone: true } },
          vehicle: { select: { id: true, brand: true, model: true, plate: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

/** The customer to tell about the latest decision on a booking, in their language. */
export function extensionCustomer(bookingId: string) {
  return prisma.bookingExtension.findFirstOrThrow({
    where: { bookingId, status: { not: "REQUESTED" } },
    orderBy: { decidedAt: "desc" },
    select: {
      newEndAt: true,
      extraCents: true,
      booking: {
        select: {
          id: true,
          reference: true,
          billedToPartner: true,
          user: { select: { email: true, name: true, locale: true, deletedAt: true } },
        },
      },
    },
  });
}
