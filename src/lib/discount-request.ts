// A customer who has already booked can ask for an offer that came out since: when, and at what
// price. Pure. Not a right of withdrawal: car rental has none (C. conso L221-28 12°), this is a
// commercial gesture, which is why staff decides.

import type { BookingStatus } from "./booking-status";
import type { DiscountRule } from "./discount";
import { RENTAL_POLICY } from "./rental-policy";
import { quoteRental } from "./rental-quote";
import type { OptionUnit } from "./rental-options";

const DAY_MS = 86_400_000;

type RequestableBooking = {
  status: BookingStatus;
  startAt: Date;
  endAt: Date | null;
  dailyRateCents: number;
  depositCents: number;
  totalCents: number;
  deliveryFeeCents?: number;
  /** Options taken (D47): in the total, never discounted. */
  options?: readonly { name: string; dailyRateCents: number; unit?: OptionUnit }[];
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
export function offerForBooking(
  booking: RequestableBooking & { billedToPartner?: boolean; agreedRate?: boolean },
  rules: DiscountRule[],
  now: Date,
) {
  // A courtesy car lent without an end (SAV) has no price to improve.
  if (booking.status !== "PENDING" || booking.endAt === null) return null;
  // Never on a courtesy car (partner rate, D34) nor on a rate agreed at the counter (D31).
  if (booking.billedToPartner || booking.agreedRate) return null;
  const deadline = offerRequestDeadline(booking);
  if (now >= deadline) return null;
  const quote = quoteRental(
    booking,
    { start: booking.startAt, end: booking.endAt },
    rules,
    booking.options ?? [],
  );
  const totalCents = quote.totalCents + (booking.deliveryFeeCents ?? 0);
  if (!quote.discount || totalCents >= booking.totalCents) return null;
  return { discount: quote.discount, totalCents, deadline };
}

/**
 * The better price the agency may grant on its own (owner request: "a discount is available",
 * staff applies it). Unlike the customer's request, a confirmed booking counts (D32: every
 * booking is confirmed at once) and there is no deadline: until the keys go out and the invoice.
 * Never on a courtesy car nor on a rate agreed at the counter (it replaces discounts, D31).
 */
export function agencyOfferForBooking(
  booking: RequestableBooking & {
    pickedUp: boolean;
    invoiced: boolean;
    billedToPartner: boolean;
    agreedRate: boolean;
  },
  rules: DiscountRule[],
) {
  if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") return null;
  if (booking.endAt === null || booking.pickedUp || booking.invoiced) return null;
  if (booking.billedToPartner || booking.agreedRate) return null;
  const quote = quoteRental(
    booking,
    { start: booking.startAt, end: booking.endAt },
    rules,
    booking.options ?? [],
  );
  const totalCents = quote.totalCents + (booking.deliveryFeeCents ?? 0);
  if (!quote.discount || totalCents >= booking.totalCents) return null;
  return { discount: quote.discount, totalCents };
}
