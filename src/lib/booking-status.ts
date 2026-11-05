// Booking status changes made by staff. Pure: usable in Server Actions and tests.
// COMPLETED is not here: the return condition report sets it (src/server/fleet-care.ts).

export type BookingStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "COMPLETED";
export type AdminBookingTarget = "CONFIRMED" | "CANCELLED";
export type BookingStatusError = "statusChanged" | "alreadyPickedUp" | "discountRequestPending";

/**
 * Whether staff may move a booking to `target`:
 * - confirm a PENDING one (paid at the counter, until online payment exists);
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
