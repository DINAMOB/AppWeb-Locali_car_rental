// Lapsed bookings ("réservations caduques"). A PENDING booking holds its car (Booking_no_overlap).
// Since D32 an order is confirmed at once: only a guest booking waits (for its emailed link, with
// its own expiresAt) and a courtesy car for the partner's order form (D40). Once the pick-up time
// is this far behind, a PENDING booking lapses and the car is free again, so nothing forgotten
// blocks it for good. The delay is the no-show rule of the rental terms (CGL art. 11: held 1 hour
// after the planned time). Never a courtesy car (billedToPartner): the agency cancels it by hand.
// A night booking nobody accepted (needsApproval, D62) does not get that hour: cancelled an hour
// after the request (Booking.approvalDueAt, expireStaleBookings).
// CONFIRMED bookings never lapse on their own: staff decides (the dashboard lists late departures).

import { RENTAL_POLICY } from "./rental-policy";

const HOUR_MS = 3_600_000;

/** Hours after the planned pick-up before an unconfirmed booking lapses (CGL art. 11). */
export const LAPSE_GRACE_HOURS = RENTAL_POLICY.noShowGraceHours;

/** PENDING bookings starting before this instant have lapsed. */
export const lapseCutoff = (now: Date) => new Date(now.getTime() - LAPSE_GRACE_HOURS * HOUR_MS);

/** When a booking still PENDING lapses. */
export const lapsesAt = (startAt: Date) =>
  new Date(startAt.getTime() + LAPSE_GRACE_HOURS * HOUR_MS);
