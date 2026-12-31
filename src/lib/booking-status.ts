// Booking status changes made by staff. Pure: usable in Server Actions and tests.
import { agencyDay } from "./driver";
import { endOrOpen } from "./open-end";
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

/**
 * Quick filters of the back-office list (owner request: sorted like the vehicles): each phase
 * belongs to one group, "toHandle" first (late, no-show, waiting).
 */
export const BOOKING_GROUPS = [
  "all",
  "toHandle",
  "today",
  "upcoming",
  "ongoing",
  "completed",
  "cancelled",
] as const;
export type BookingGroup = (typeof BOOKING_GROUPS)[number];

const GROUP_OF: Record<BookingPhase, Exclude<BookingGroup, "all">> = {
  overdue: "toHandle",
  noShow: "toHandle",
  pending: "toHandle",
  pickupToday: "today",
  returnToday: "today",
  upcoming: "upcoming",
  ongoing: "ongoing",
  completed: "completed",
  cancelled: "cancelled",
};

export const inBookingGroup = (group: BookingGroup, phase: BookingPhase) =>
  group === "all" || GROUP_OF[phase] === group;

export function bookingPhase(
  b: {
    status: BookingStatus;
    startAt: Date;
    endAt: Date | null;
    pickedUp: boolean;
    returned: boolean;
  },
  now: Date,
  dayOf: (d: Date) => string,
): BookingPhase {
  if (b.status === "CANCELLED") return "cancelled";
  if (b.status === "COMPLETED" || b.returned) return "completed";
  // A courtesy car can leave before its order form (D75): out, whatever still waits.
  if (b.status === "PENDING" && !b.pickedUp) return "pending";
  const today = dayOf(now);
  if (b.pickedUp) {
    // A courtesy car with no end yet (SAV) is simply out until its reception.
    if (b.endAt === null) return "ongoing";
    if (b.endAt < now) return "overdue";
    return dayOf(b.endAt) === today ? "returnToday" : "ongoing";
  }
  if (b.startAt < now) return dayOf(b.startAt) === today ? "pickupToday" : "noShow";
  return dayOf(b.startAt) === today ? "pickupToday" : "upcoming";
}

/** bookingPhase from a booking with its condition report kinds, in agency days. */
export function phaseOf(
  b: { status: BookingStatus; startAt: Date; endAt: Date | null; inspections: { kind: string }[] },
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

/** Desk order: what waits for the agency first, then what is to come, then the archive. */
const DESK_RANK: Record<BookingPhase, number> = {
  pending: 0,
  overdue: 1,
  noShow: 2,
  pickupToday: 3,
  returnToday: 4,
  upcoming: 5,
  ongoing: 6,
  completed: 7,
  cancelled: 7,
};

/**
 * The back office list in desk order: bookings waiting (to confirm, late, due today) on top,
 * the coming ones from the nearest, the ongoing ones from the nearest return, then the
 * finished and cancelled ones from the newest. Pure; `now` from the caller.
 */
export function sortForDesk<
  T extends {
    status: BookingStatus;
    startAt: Date;
    endAt: Date | null;
    inspections: { kind: string }[];
  },
>(bookings: T[], now: Date): T[] {
  const keyed = bookings.map((b) => ({ b, rank: DESK_RANK[phaseOf(b, now)] }));
  const time = (x: { b: T; rank: number }) =>
    x.rank >= DESK_RANK.completed
      ? -x.b.startAt.getTime()
      : x.rank === DESK_RANK.ongoing ||
          x.rank === DESK_RANK.returnToday ||
          x.rank === DESK_RANK.overdue
        ? endOrOpen(x.b.endAt).getTime()
        : x.b.startAt.getTime();
  return keyed.sort((x, y) => x.rank - y.rank || time(x) - time(y)).map((x) => x.b);
}
