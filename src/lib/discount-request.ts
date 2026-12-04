// A customer who has already booked can ask for an offer that came out since: when, and at what
// price. Pure. Not a right of withdrawal: car rental has none (C. conso L221-28 12°), this is a
// commercial gesture, which is why staff decides.

import type { BookingStatus } from "./booking-status";
import type { DiscountRule } from "./discount";
import { RENTAL_POLICY } from "./rental-policy";
import { quoteRental } from "./rental-quote";

const DAY_MS = 86_400_000;

type RequestableBooking = {
  status: BookingStatus;
  startAt: Date;
  endAt: Date | null;
  dailyRateCents: number;
  depositCents: number;
  totalCents: number;
  deliveryFeeCents?: number;
};

/** The window closes RENTAL_POLICY.offerRequestDaysBeforeStart before pick-up. */
export function offerRequestDeadline(booking: { startAt: Date }): Date {
  return new Date(booking.startAt.getTime() - RENTAL_POLICY.offerRequestDaysBeforeStart * DAY_MS);
}

/**
 * The better price this booking could get, or null. PENDING only: a request is asked well before
 * the deposit, which opens later. The booking's frozen rate is the base,
 * so a rate change since the order does not count. `rules` are those of this vehicle and
 * customer (listVehicleDiscounts), an offer they already asked for left out.
 */
export function offerForBooking(booking: RequestableBooking, rules: DiscountRule[], now: Date) {
  // A courtesy car lent without an end (SAV) has no price to improve.
  if (booking.status !== "PENDING" || booking.endAt === null) return null;
  const deadline = offerRequestDeadline(booking);
  if (now >= deadline) return null;
  const quote = quoteRental(booking, { start: booking.startAt, end: booking.endAt }, rules);
  const totalCents = quote.totalCents + (booking.deliveryFeeCents ?? 0);
  if (!quote.discount || totalCents >= booking.totalCents) return null;
  return { discount: quote.discount, totalCents, deadline };
}
