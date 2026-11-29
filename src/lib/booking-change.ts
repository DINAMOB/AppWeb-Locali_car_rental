// Changes staff makes to a booking after it was taken (D36): new dates before the keys go out
// (customer mistake, flight moved) and an early return. Pure: Server Actions and tests.
// The price goes through quoteRental with the rate and the discount percent agreed on the
// booking: a rule changed since never applies to it, a new one neither.

import { discountAmountCents } from "./discount";
import { quoteRental } from "./rental-quote";

export type BookingChangeError =
  | "rescheduleInvalid"
  | "rescheduleSame"
  | "rescheduleClosed"
  | "rescheduleExtended"
  | "rescheduleUnavailable"
  | "statusChanged";

type Agreed = {
  dailyRateCents: number;
  depositCents: number;
  discountPercent: number | null;
  /** Delivery agreed (D38): kept as is, new dates do not move the customer's address. */
  deliveryFeeCents?: number;
};

/** Total and discount for a new period, at the booking's agreed rate and discount percent. */
export function repriceBooking(booking: Agreed, period: { start: Date; end: Date }) {
  const quote = quoteRental(booking, period);
  const discountCents =
    booking.discountPercent === null
      ? 0
      : discountAmountCents(quote.grossCents, booking.discountPercent);
  return {
    days: quote.days,
    totalCents: quote.grossCents - discountCents + (booking.deliveryFeeCents ?? 0),
    discountCents,
  };
}

/**
 * New dates are possible while the car has not gone out, on a booking still on (PENDING or
 * CONFIRMED) and never extended (an extension already moved the return and has its own price).
 */
export function checkReschedule(
  booking: { status: string; pickedUp: boolean; extended: boolean; startAt: Date; endAt: Date },
  period: { start: Date; end: Date },
): BookingChangeError | null {
  if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") return "rescheduleClosed";
  if (booking.pickedUp) return "rescheduleClosed";
  if (booking.extended) return "rescheduleExtended";
  if (!(period.end > period.start)) return "rescheduleInvalid";
  if (
    period.start.getTime() === booking.startAt.getTime() &&
    period.end.getTime() === booking.endAt.getTime()
  ) {
    return "rescheduleSame";
  }
  return null;
}

/**
 * Early return: the rental ends when the car is back, if that is before the planned end (and
 * after the start: a car handed over ahead of time keeps its planned dates).
 */
export function earlyReturnEnd(booking: { startAt: Date; endAt: Date }, now: Date): Date | null {
  return now < booking.endAt && now > booking.startAt ? now : null;
}
