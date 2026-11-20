// Booking status changes made by staff. Pure: usable in Server Actions and tests.
import { agencyDay } from "./driver";
// COMPLETED is not here: the return condition report sets it (src/server/fleet-care.ts).

export type BookingStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "COMPLETED";
export type AdminBookingTarget = "CONFIRMED" | "CANCELLED";
export type BookingStatusError = "statusChanged" | "alreadyPickedUp" | "discountRequestPending";

/**
 * Whether staff may move a booking to `target`:
 * - confirm a PENDING one (its deposit is secured, src/server/deposits.ts);
 * - cancel a PENDING or CONFIRMED one, as long as the keys have not been handed over.
 * A cancelled booking is never reopened: its slot may have been rebooked since.
 */
export function checkAdminTransition(
  booking: { status: BookingStatus; pickedUp: boolean },
  target: AdminBookingTarget,
): BookingStatusError | null {
  if (target === "CONFIRMED") return booking.status === "PENDING" ? null : "statusChanged";
  if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") return "statusChanged";
  return booking.pickedUp ? "alreadyPickedUp" : null;
}

/** Statuses a booking must be in for the transition, used as an atomic precondition. */
export const ALLOWED_FROM: Record<AdminBookingTarget, BookingStatus[]> = {
  CONFIRMED: ["PENDING"],
  CANCELLED: ["PENDING", "CONFIRMED"],
};

/**
 * What is happening with a booking, for people (staff and customers) rather than the stored
 * status: a CONFIRMED booking may be to come, picked up, late to come back or a no-show.
 * `today`: agency day of `now` (YYYY-MM-DD), `dayOf`: agency day of an instant.
 */
export const BOOKING_PHASES = [
  "pending",
  "upcoming",
  "pickupToday",
  "ongoing",
  "returnToday",
  "overdue",
  "noShow",
  "completed",
  "cancelled",
] as const;
export type BookingPhase = (typeof BOOKING_PHASES)[number];

export function bookingPhase(
  b: { status: BookingStatus; startAt: Date; endAt: Date; pickedUp: boolean; returned: boolean },
  now: Date,
  dayOf: (d: Date) => string,
): BookingPhase {
  if (b.status === "CANCELLED") return "cancelled";
  if (b.status === "COMPLETED" || b.returned) return "completed";
  if (b.status === "PENDING") return "pending";
  const today = dayOf(now);
  if (b.pickedUp) {
    if (b.endAt < now) return "overdue";
    return dayOf(b.endAt) === today ? "returnToday" : "ongoing";
  }
  if (b.startAt < now) return dayOf(b.startAt) === today ? "pickupToday" : "noShow";
  return dayOf(b.startAt) === today ? "pickupToday" : "upcoming";
}

/** bookingPhase from a booking with its condition report kinds, in agency days. */
export function phaseOf(
  b: { status: BookingStatus; startAt: Date; endAt: Date; inspections: { kind: string }[] },
  now: Date,
): BookingPhase {
  return bookingPhase(
    {
      ...b,
      pickedUp: b.inspections.some((i) => i.kind === "PICKUP"),
      returned: b.inspections.some((i) => i.kind === "RETURN"),
    },
    now,
    agencyDay,
  );
}
