import "server-only";
import { agencyOfferForBooking, offerForBooking } from "@/lib/discount-request";
import { prisma } from "@/lib/prisma";
import { listVehicleDiscounts } from "./discounts";

/**
 * What the customer can do about offers on one of their bookings: the offer they may still ask
 * for, and their requests so far. userId from requireUser(): someone else's booking is null.
 * An offer already asked for is left out: a refusal is not asked again.
 */
export async function getBookingOfferState(userId: string, bookingId: string, now: Date) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: {
      status: true,
      startAt: true,
      endAt: true,
      dailyRateCents: true,
      depositCents: true,
      totalCents: true,
      deliveryFeeCents: true,
      billedToPartner: true,
      dailyRateNote: true,
      options: { select: { name: true, description: true, dailyRateCents: true, unit: true } },
      vehicle: { select: { id: true, category: true } },
      discountRequests: {
        select: {
          id: true,
          discountId: true,
          status: true,
          percent: true,
          totalCents: true,
          previousTotalCents: true,
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!booking) return null;
  const requests = booking.discountRequests;
  const asked = new Set(requests.map((r) => r.discountId));
  const rules = (await listVehicleDiscounts(booking.vehicle, userId, now)).filter(
    (r) => !asked.has(r.id),
  );
  const pending = requests.some((r) => r.status === "PENDING");
  return {
    totalCents: booking.totalCents,
    latest: requests[0] ?? null,
    // One request at a time: staff answers it first.
    offer: pending
      ? null
      : offerForBooking({ ...booking, agreedRate: booking.dailyRateNote !== null }, rules, now),
  };
}

/** The customer asks. Everything is recomputed here. False when there is nothing to ask for. */
export async function requestDiscount(userId: string, bookingId: string, now: Date) {
  const state = await getBookingOfferState(userId, bookingId, now);
  if (!state?.offer) return false;
  const { discount, totalCents } = state.offer;
  // The unique (bookingId, discountId) index refuses a double click.
  const { count } = await prisma.discountRequest.createMany({
    data: {
      bookingId,
      discountId: discount.id,
      percent: discount.percent,
      discountCents: discount.amountCents,
      totalCents,
      previousTotalCents: state.totalCents,
    },
    skipDuplicates: true,
  });
  return count === 1;
}

const requestView = {
  id: true,
  percent: true,
  discountCents: true,
  totalCents: true,
  previousTotalCents: true,
  createdAt: true,
  booking: {
    select: {
      id: true,
      reference: true,
      user: { select: { name: true, email: true, phone: true } },
      vehicle: { select: { id: true, brand: true, model: true, plate: true } },
    },
  },
} as const;

/** Requests waiting for staff (caller has run requireAdmin()), on bookings still open to them. */
export function listPendingDiscountRequests() {
  return prisma.discountRequest.findMany({
    where: {
      status: "PENDING",
      booking: { status: { in: ["PENDING", "CONFIRMED"] }, invoices: { none: {} } },
    },
    select: requestView,
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Staff answers. Accepting changes the price of the booking; both writes are conditional, so a
 * booking confirmed, cancelled or repriced in between makes it fail instead of overwriting.
 * The contract stays frozen: the accepted request is shown with it as an amendment.
 */
export async function decideDiscountRequest(
  requestId: string,
  approve: boolean,
  adminName: string,
  now: Date,
) {
  return prisma.$transaction(async (tx) => {
    // One answer at a time: the second one finds the request already decided.
    await tx.$queryRaw`
      SELECT b.id FROM "Booking" b JOIN "DiscountRequest" r ON r."bookingId" = b.id
      WHERE r.id = ${requestId}::uuid FOR UPDATE OF b`;
    const request = await tx.discountRequest.findFirst({
      where: { id: requestId, status: "PENDING" },
      select: {
        bookingId: true,
        discountId: true,
        percent: true,
        discountCents: true,
        totalCents: true,
        previousTotalCents: true,
      },
    });
    if (!request) return null;
    if (approve) {
      const { count } = await tx.booking.updateMany({
        where: {
          id: request.bookingId,
          // Confirmed only means the deposit is secured: the price can change until the invoice.
          status: { in: ["PENDING", "CONFIRMED"] },
          invoices: { none: {} },
          totalCents: request.previousTotalCents,
          // Never a courtesy car (partner rate, D34) nor a rate agreed at the counter (D31).
          billedToPartner: false,
          dailyRateNote: null,
        },
        data: {
          totalCents: request.totalCents,
          discountCents: request.discountCents,
          discountPercent: request.percent,
          discountId: request.discountId,
        },
      });
      if (count !== 1) return null;
    }
    await tx.discountRequest.update({
      where: { id: requestId },
      data: {
        status: approve ? "APPROVED" : "REJECTED",
        decidedAt: now,
        decidedByName: adminName,
      },
    });
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: request.bookingId },
      select: {
        id: true,
        reference: true,
        user: { select: { email: true, name: true, locale: true, deletedAt: true } },
      },
    });
    return { booking, percent: request.percent, totalCents: request.totalCents };
  });
}

/**
 * The discount the agency could grant on this booking now (agencyOfferForBooking), or null.
 * Read with the booking's own customer: a discount reserved to someone else never shows.
 * An offer already answered (refused or accepted) is left out.
 */
export async function findAgencyOffer(bookingId: string, now: Date) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      userId: true,
      status: true,
      startAt: true,
      endAt: true,
      dailyRateCents: true,
      dailyRateNote: true,
      depositCents: true,
      totalCents: true,
      deliveryFeeCents: true,
      options: { select: { name: true, description: true, dailyRateCents: true, unit: true } },
      billedToPartner: true,
      vehicle: { select: { id: true, category: true } },
      inspections: { where: { kind: "PICKUP" }, select: { id: true } },
      invoices: { where: { voidedAt: null }, select: { id: true } },
      discountRequests: { select: { discountId: true } },
    },
  });
  if (!booking) return null;
  const asked = new Set(booking.discountRequests.map((r) => r.discountId));
  const rules = (await listVehicleDiscounts(booking.vehicle, booking.userId, now)).filter(
    (r) => !asked.has(r.id),
  );
  const offer = agencyOfferForBooking(
    {
      ...booking,
      pickedUp: booking.inspections.length > 0,
      invoiced: booking.invoices.length > 0,
      agreedRate: booking.dailyRateNote !== null,
    },
    rules,
  );
  return offer && { ...offer, previousTotalCents: booking.totalCents };
}

/**
 * Staff grants the available discount: recomputed here, written as an accepted request (the
 * contract shows it as an amendment, like a customer's request), the price changed only if it
 * is still the one the offer was computed from. Null when there is nothing (left) to grant.
 */
export async function applyAgencyOffer(bookingId: string, adminName: string, now: Date) {
  const offer = await findAgencyOffer(bookingId, now);
  if (!offer) return null;
  return prisma.$transaction(async (tx) => {
    // recordCounterPayment locks this row without changing it: wait, then look for its invoice.
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId}::uuid FOR UPDATE`;
    const { count } = await tx.booking.updateMany({
      where: {
        id: bookingId,
        status: { in: ["PENDING", "CONFIRMED"] },
        invoices: { none: { voidedAt: null } },
        totalCents: offer.previousTotalCents,
      },
      data: {
        totalCents: offer.totalCents,
        discountCents: offer.discount.amountCents,
        discountPercent: offer.discount.percent,
        discountId: offer.discount.id,
      },
    });
    if (count !== 1) return null;
    await tx.discountRequest.create({
      data: {
        bookingId,
        discountId: offer.discount.id,
        percent: offer.discount.percent,
        discountCents: offer.discount.amountCents,
        totalCents: offer.totalCents,
        previousTotalCents: offer.previousTotalCents,
        status: "APPROVED",
        decidedAt: now,
        decidedByName: adminName,
      },
    });
    return offer;
  });
}
