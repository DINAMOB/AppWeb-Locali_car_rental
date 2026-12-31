/**
 * Courtesy cars lent to the after-sales partner (SAV) may leave without a known return: their
 * Booking.endAt is null until the reception (migration sav_open_end). Like the database, whose
 * tstzrange(startAt, NULL) is unbounded, the code reads a missing end as "never ends" for
 * availability and ordering, and shows it with the "open end" text.
 */
export const OPEN_END = new Date("9999-12-31T00:00:00.000Z");

/**
 * A vehicle appointment without a known end is stored with OPEN_END (D73): every "endAt > x" rule
 * holds the car without a special case. Null when the end is open, to show the "open end" text.
 */
export function knownEnd(end: Date): Date | null {
  return end.getTime() === OPEN_END.getTime() ? null : end;
}

/** The end to compare or sort with: a missing end is later than any date. */
export function endOrOpen(end: Date | null): Date {
  return end ?? OPEN_END;
}

/**
 * Prisma filter "still on after `at`": SQL leaves a null end out of `endAt > x`, so an open-ended
 * courtesy booking needs its own branch. Put it under AND when the query has another OR.
 */
export function endsAfter(at: Date, inclusive = false) {
  return {
    OR: [{ endAt: inclusive ? { gte: at } : { gt: at } }, { endAt: null }],
  };
}

/**
 * Prisma filter "still holds the car after `at`", for availability: like endsAfter, but an open
 * end holds only until its holdUntil (the next booking or appointment planned when the loan was
 * made), as Booking_no_overlap reads it. Put it under AND when the query has another OR.
 */
export function holdsAfter(at: Date) {
  return {
    OR: [
      { endAt: { gt: at } },
      { endAt: null, holdUntil: null },
      { endAt: null, holdUntil: { gt: at } },
    ],
  };
}

/**
 * Prisma filter "over before `at`", for the retention purges: an open-ended booking cancelled
 * before its reception keeps a null end forever, so its start dates it instead. One still on is
 * never over.
 */
export function endedBefore(at: Date) {
  return {
    OR: [{ endAt: { lt: at } }, { endAt: null, status: "CANCELLED" as const, startAt: { lt: at } }],
  };
}
