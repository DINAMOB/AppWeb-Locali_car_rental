// Lapsed bookings ("réservations caduques"). A PENDING booking holds its car (Booking_no_overlap)
// until the deposit is in, which confirms it (src/server/deposits.ts). A customer who never
// deposits would block the car forever: once the pick-up time is this far behind, the booking
// lapses and the car is free again. The delay is the no-show rule of the rental terms (CGL
// art. 11: held 1 hour after the planned time). CONFIRMED bookings never lapse on their own: a
// deposit is at stake, staff decides (the dashboard lists late departures).

import { RENTAL_POLICY } from "./rental-policy";

const HOUR_MS = 3_600_000;

/** Hours after the planned pick-up before an unconfirmed booking lapses (CGL art. 11). */
export const LAPSE_GRACE_HOURS = RENTAL_POLICY.noShowGraceHours;

/** PENDING bookings starting before this instant have lapsed. */
export const lapseCutoff = (now: Date) => new Date(now.getTime() - LAPSE_GRACE_HOURS * HOUR_MS);

/** When a booking still without deposit lapses. */
export const lapsesAt = (startAt: Date) =>
  new Date(startAt.getTime() + LAPSE_GRACE_HOURS * HOUR_MS);
