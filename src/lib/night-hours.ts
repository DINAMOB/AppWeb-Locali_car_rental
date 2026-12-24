// Night pick-ups and returns (D62): from 7 p.m. to 7 a.m. at the agency nobody is at the counter. An
// online booking that starts or ends then waits PENDING (Booking.needsApproval) until staff accepts
// it, and is cancelled an hour after the request if nobody did (approvalDueAt, expireStaleBookings,
// owner request 2026-12-24). The agency's own
// bookings are never concerned. Pure: the booking page, the server and the tests.

import { RENTAL_POLICY } from "./rental-policy";
import { agencyDayAndTime } from "./rental-search";

/** Whether this instant falls in the night at the agency: 19:00 included, 07:00 excluded. */
export function isNightTime(at: Date): boolean {
  const hour = Number(agencyDayAndTime(at).time.slice(0, 2));
  return hour >= RENTAL_POLICY.nightStartHour || hour < RENTAL_POLICY.nightEndHour;
}

/** Whether an online order for this period must be accepted by staff: pick-up or return at night. */
export const needsNightApproval = (period: { start: Date; end: Date }): boolean =>
  isNightTime(period.start) || isNightTime(period.end);

/** Until when staff may accept a night booking requested at `requestedAt`. */
export const nightApprovalDue = (requestedAt: Date): Date =>
  new Date(requestedAt.getTime() + RENTAL_POLICY.nightApprovalMinutes * 60_000);
