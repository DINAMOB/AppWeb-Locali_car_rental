// Changes staff makes to a booking after it was taken (D36): new dates before the keys go out
// (customer mistake, flight moved) or a new daily rate, and an early return. Pure: Server Actions and tests.
// The price goes through quoteRental with the rate and the discount percent agreed on the
// booking: a rule changed since never applies to it, a new one neither.

import { MAX_RATE_NOTE_LENGTH, readAgencyRate } from "./agency-rate";
import { discountAmountCents } from "./discount";
import { quoteRental } from "./rental-quote";
import type { OptionUnit } from "./rental-options";

export type BookingChangeError =
  | "rescheduleInvalid"
  | "rescheduleSame"
  | "rescheduleClosed"
  | "rescheduleExtended"
  | "rescheduleStartFixed"
  | "rescheduleUnavailable"
  | "openEndInvoiced"
  | "invalidRate"
  | "rateNoteRequired"
  | "statusChanged"
  | "vehicleChangeSame"
  | "vehicleChangeUnavailable"
  | "vehicleChangeYoungDriver";

type Agreed = {
  dailyRateCents: number;
  depositCents: number;
  discountPercent: number | null;
  /** Delivery agreed (D38): kept as is, new dates do not move the customer's address. */
  deliveryFeeCents?: number;
  /** Options taken (D47): priced per day again on the new dates, never discounted. */
  options?: readonly { name: string; dailyRateCents: number; unit?: OptionUnit }[];
};

/** Total and discount for a new period, at the booking's agreed rate and discount percent. */
export function repriceBooking(booking: Agreed, period: { start: Date; end: Date }) {
  const quote = quoteRental(booking, period, [], booking.options ?? []);
  const discountCents =
    booking.discountPercent === null
      ? 0
      : discountAmountCents(quote.grossCents, booking.discountPercent);
  return {
    days: quote.days,
    totalCents:
      quote.grossCents - discountCents + quote.optionsCents + (booking.deliveryFeeCents ?? 0),
    discountCents,
  };
}

/**
 * New daily rate typed with the dates, in euros: unchanged (empty, or the booking's own rate) is
 * null. Changed: a positive amount and a reason (as at the counter, D31).
 */
export function readNewDailyRate(
  raw: string,
  note: string,
  currentCents: number,
):
  | { ok: true; value: { dailyRateCents: number; note: string } | null }
  | { ok: false; error: "invalidRate" | "rateNoteRequired" } {
  const rate = readAgencyRate(raw, currentCents);
  if (!rate.ok) return rate;
  if (rate.cents === null) return { ok: true, value: null };
  const reason = note.trim().slice(0, MAX_RATE_NOTE_LENGTH);
  if (!reason) return { ok: false, error: "rateNoteRequired" };
  return { ok: true, value: { dailyRateCents: rate.cents, note: reason } };
}

/**
 * New dates are possible on a booking still on (PENDING or CONFIRMED) and never extended (an
 * extension already moved the return and has its own price). Once the car has gone out, only
 * the return moves (owner request, simpler than an extension): the departure happened.
 * A null end (D77): the return is not known any more, for a courtesy car (SAV) not invoiced yet.
 * Such a loan changes even once extended (D80): one flat rate, priced again on the whole period.
 */
export function checkReschedule(
  booking: {
    status: string;
    pickedUp: boolean;
    /** Back, even while still waiting for its order form (SAV). */
    returned?: boolean;
    extended: boolean;
    startAt: Date;
    endAt: Date | null;
    billedToPartner?: boolean;
    invoiced?: boolean;
  },
  period: { start: Date; end: Date | null },
  /** A new daily rate typed with the dates (owner request): the change is not "the same". */
  rateChanged = false,
): BookingChangeError | null {
  if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") return "rescheduleClosed";
  if (booking.returned) return "rescheduleClosed";
  if (booking.extended && (!booking.billedToPartner || booking.invoiced)) {
    return "rescheduleExtended";
  }
  if (booking.pickedUp && period.start.getTime() !== booking.startAt.getTime()) {
    return "rescheduleStartFixed";
  }
  if (period.end === null) {
    if (!booking.billedToPartner) return "rescheduleInvalid"; // Booking_open_end_sav
    if (booking.invoiced) return "openEndInvoiced"; // an invoice needs its end
  } else if (!(period.end > period.start)) return "rescheduleInvalid";
  if (
    period.start.getTime() === booking.startAt.getTime() &&
    (period.end?.getTime() ?? null) === (booking.endAt?.getTime() ?? null) &&
    !rateChanged
  ) {
    return "rescheduleSame";
  }
  return null;
}

/**
 * Another car for a booking (owner request), on the same rule as new dates: still on, not gone
 * out, never extended. A young driver needs a car that takes young drivers (driverLimits).
 */
export function checkVehicleChange(
  booking: {
    status: string;
    pickedUp: boolean;
    extended: boolean;
    vehicleId: string;
    youngDriver: boolean;
  },
  vehicle: { id: string; youngDriverDepositCents: number | null },
): BookingChangeError | null {
  if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") return "rescheduleClosed";
  if (booking.pickedUp) return "rescheduleClosed";
  if (booking.extended) return "rescheduleExtended";
  if (vehicle.id === booking.vehicleId) return "vehicleChangeSame";
  if (booking.youngDriver && vehicle.youngDriverDepositCents === null) {
    return "vehicleChangeYoungDriver";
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
