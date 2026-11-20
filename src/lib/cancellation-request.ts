// Customer's request to cancel a booking (account booking page). Pure. The rules are those of the
// rental terms (CGL art. 11): at the latest 24 hours before the pick-up, with a 30 % fee. A request
// made in time is a right: staff records the cancellation (never refuses it) and handles any
// refund on their side. There is no right of withdrawal for car rental
// (C. conso L221-28 12°), so the screen never speaks of one.

import { RENTAL_POLICY } from "./rental-policy";

const HOUR_MS = 3_600_000;

/** Longest message the customer may add (it reaches staff only, never an email). */
export const CANCELLATION_MESSAGE_MAX = 500;

/** Last moment to ask: RENTAL_POLICY.cancellationNoticeHours before the pick-up. */
export const cancellationDeadline = (startAt: Date) =>
  new Date(startAt.getTime() - RENTAL_POLICY.cancellationNoticeHours * HOUR_MS);

/** Fee the terms provide for, in cents (rounded to the cent). */
export const cancellationFeeCents = (totalCents: number) =>
  Math.round((totalCents * RENTAL_POLICY.cancellationFeePercent) / 100);

export type CancellationAvailability = "open" | "tooLate" | "closed";

/**
 * Whether the customer may ask: booking still open (pending or confirmed), keys not handed over,
 * no request already waiting for staff, and before the deadline. "tooLate": the booking is open
 * but the deadline has passed (the customer calls the agency).
 */
export function cancellationAvailability(
  booking: { status: string; pickedUp: boolean; startAt: Date },
  hasPendingRequest: boolean,
  now: Date,
): CancellationAvailability {
  const open =
    (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
    !booking.pickedUp &&
    !hasPendingRequest;
  if (!open) return "closed";
  return now < cancellationDeadline(booking.startAt) ? "open" : "tooLate";
}

/** The customer's message from the form: line breaks kept, trimmed, capped. Null when empty. */
export function parseCancellationMessage(value: unknown): string | null {
  const text = String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, CANCELLATION_MESSAGE_MAX);
  return text || null;
}
