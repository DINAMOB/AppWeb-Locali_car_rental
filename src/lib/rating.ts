/** Star ratings: rules shared by the server (checks) and the pages (what to show). */
export const MAX_STARS = 5;

/**
 * A booking can be rated by its customer once the rental is over: confirmed (or marked
 * completed), its return time passed and the keys handed over: a no-show stays CONFIRMED until the
 * agency cancels it, and never drove the car. Pending or cancelled bookings never can.
 */
export function isRateable(
  booking: { status: string; endAt: Date | null; inspections: { kind: string }[] },
  now: Date,
): boolean {
  return (
    booking.inspections.some((i) => i.kind === "PICKUP") &&
    (booking.status === "CONFIRMED" || booking.status === "COMPLETED") &&
    booking.endAt !== null &&
    booking.endAt <= now
  );
}

/** Form value -> 1..5, or null for anything else. */
export function parseStars(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= MAX_STARS ? n : null;
}
