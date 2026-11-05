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
  createdAt: Date;
  startAt: Date;
  endAt: Date;
  dailyRateCents: number;
  depositCents: number;
  totalCents: number;
};

/** The window closes after RENTAL_POLICY.offerRequestDays, or at pick-up if that comes first. */
export function offerRequestDeadline(booking: { createdAt: Date; startAt: Date }): Date {
  const end = booking.createdAt.getTime() + RENTAL_POLICY.offerRequestDays * DAY_MS;
  return new Date(Math.min(end, booking.startAt.getTime()));
}

/**
 * The better price this booking could get, or null. PENDING only: a confirmed booking is paid
 * and invoiced, changing its price would be a refund. The booking's frozen rate is the base,
 * so a rate change since the order does not count. `rules` are those of this vehicle and
 * customer (listVehicleDiscounts), an offer they already asked for left out.
 */
export function offerForBooking(booking: RequestableBooking, rules: DiscountRule[], now: Date) {
  if (booking.status !== "PENDING") return null;
  const deadline = offerRequestDeadline(booking);
  if (now >= deadline) return null;
  const quote = quoteRental(booking, { start: booking.startAt, end: booking.endAt }, rules);
  if (!quote.discount || quote.totalCents >= booking.totalCents) return null;
  return { discount: quote.discount, totalCents: quote.totalCents, deadline };
}
