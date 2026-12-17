// What an online order may ask for (audit 2026-12-16, "fleet blocking"): since D32 an online
// booking is confirmed at once and never lapses, so a single account must not be able to hold the
// fleet for months. The agency is never limited (createdByStaffName). The limits are in
// RENTAL_POLICY; createBooking enforces them, the vehicle and booking pages only warn early.

import { RENTAL_POLICY } from "./rental-policy";
import { onlineEarliestStart } from "./rental-search";

const DAY_MS = 24 * 3_600_000;

export type OnlinePeriodError = "startTooSoon" | "tooLong" | "tooFarAhead";

/** The latest pick-up an online order may ask for: RENTAL_POLICY.onlineHorizonMonths from now. */
export function onlineLatestStart(now: Date): Date {
  const latest = new Date(now);
  latest.setUTCMonth(latest.getUTCMonth() + RENTAL_POLICY.onlineHorizonMonths);
  return latest;
}

/**
 * Why an online order may not take this period, or null. Same order of checks as createBooking:
 * time to prepare the car, then length, then how far ahead.
 */
export function onlinePeriodError(
  period: { start: Date; end: Date },
  now: Date,
): OnlinePeriodError | null {
  if (period.start < onlineEarliestStart(now)) return "startTooSoon";
  if (period.end.getTime() - period.start.getTime() > RENTAL_POLICY.maxOnlineRentalDays * DAY_MS) {
    return "tooLong";
  }
  if (period.start > onlineLatestStart(now)) return "tooFarAhead";
  return null;
}
