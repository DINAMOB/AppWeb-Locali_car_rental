import "server-only";
import { offerForBooking } from "@/lib/discount-request";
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
    offer: pending ? null : offerForBooking(booking, rules, now),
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
      vehicle: { select: { brand: true, model: true, plate: true } },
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
