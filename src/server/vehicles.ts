import "server-only";
import { holdsAfter } from "@/lib/open-end";
import { cache } from "react";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { FleetOption, FuelType, Transmission, VehicleCategory } from "@/lib/rental-search";
import { prisma } from "@/lib/prisma";
import { operationalVehicle, outNow } from "./appointments";
import { expireStaleBookings } from "./bookings";
import { lapseCutoff } from "@/lib/booking-lapse";
import { agencyToday } from "@/lib/fleet-care";
import { platePattern } from "@/lib/admin-filters";
import type { AdminVehicleFilter } from "@/lib/admin-vehicle-filter";
import type { VehicleFormError, VehicleInput } from "@/lib/vehicle-form";
import type { VehicleHold } from "@/lib/vehicle-state";

/**
 * Active vehicles, optionally limited to one fuel, category and gearbox, and to those free on a
 * period. "Free" mirrors the DB constraint Booking_no_overlap: no PENDING or
 * CONFIRMED booking intersecting [start, end). Expired or lapsed PENDING bookings are ignored
 * without being cancelled here: a public search writes nothing, so a robot hammering it cannot
 * load the database (security review 2026-12-04); expireStaleBookings releases them on insert
 * and in the cron. Callers run at request time (after connection()), which makes "now" below
 * the real current time.
 */
export async function listAvailableVehicles(filter: {
  fuel?: FuelType;
  category?: VehicleCategory;
  transmission?: Transmission;
  period?: { start: Date; end: Date };
}) {
  const { fuel, category, transmission, period } = filter;
  return prisma.vehicle.findMany({
    where: {
      active: true,
      fuel,
      category,
      transmission,
      ...(period && freeDuring(period, new Date())),
    },
    orderBy: { dailyRateCents: "asc" },
  });
}

/**
 * The one availability rule of the app, as a vehicle filter: no PENDING or CONFIRMED booking
 * (mirror of Booking_no_overlap) and no staff appointment intersecting [start, end), and the car
 * back at the agency and fit to go out (operationalVehicle): a car not returned yet is not
 * offered, even after its planned return.
 */
function freeDuring(
  /** end null: a courtesy car lent without an end (SAV), from its start on. */
  period: { start: Date; end: Date | null },
  now: Date,
  exceptBookingId?: string,
  history = false,
) {
  const { holding, bookingOverlap, appointmentOverlap } = periodRules(period, now);
  return {
    // A rental already over (paper rental typed in afterwards, D28): today's state of the car
    // says nothing about that period.
    ...(history ? {} : operationalVehicle(exceptBookingId)),
    bookings: { none: { ...holding, ...bookingOverlap } },
    // Staff appointments (technical inspection, garage…) block the car as well.
    appointments: { none: appointmentOverlap },
  };
}

/**
 * What a period collides with, as Prisma filters (freeDuring and vehicleBlockers share them).
 * An open end (SAV loan) needs its start free only: it then holds the car until the next booking
 * or appointment (holdUntil, set by createBooking), which the agency sees on the summary.
 * A booking already lent without an end holds the car until its own holdUntil (holdsAfter).
 */
function periodRules(period: { start: Date; end: Date | null }, now: Date) {
  // [start, end), or the start instant alone for an open end.
  const until = period.end ?? new Date(period.start.getTime() + 1);
  const appointmentOverlap = { startAt: { lt: until }, endAt: { gt: period.start } };
  const bookingOverlap = { startAt: { lt: until }, AND: [holdsAfter(period.start)] };
  // A PENDING booking past its confirmation window or lapsed (expireStaleBookings) holds nothing,
  // even before it is cancelled. A courtesy car waiting for its order form never lapses (D40).
  const holding = {
    OR: [
      { status: "CONFIRMED" as const },
      {
        status: "PENDING" as const,
        OR: [{ billedToPartner: true }, { startAt: { gte: lapseCutoff(now) } }],
        AND: [
          { OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] },
          // A night booking nobody accepted is over once staff's hour has passed (D62).
          {
            OR: [{ needsApproval: false }, { approvalDueAt: null }, { approvalDueAt: { gt: now } }],
          },
        ],
      },
    ],
  };
  return { holding, bookingOverlap, appointmentOverlap };
}

/**
 * Whether this active vehicle can be booked on the period (same rule as the search).
 * `exceptBookingId`: the booking being extended, whose car is out by definition.
 * `readOnly`: public pages and API, which must not write (see listAvailableVehicles); the
 * others release stale bookings first, as the database constraint does not know about them.
 */
export async function isVehicleFree(
  vehicleId: string,
  period: { start: Date; end: Date | null },
  exceptBookingId?: string,
  { history = false, readOnly = false }: { history?: boolean; readOnly?: boolean } = {},
) {
  const now = new Date();
  if (!readOnly) await expireStaleBookings(now);
  const found = await prisma.vehicle.count({
    where: { id: vehicleId, active: true, ...freeDuring(period, now, exceptBookingId, history) },
  });
  return found === 1;
}

/** Days a full search is moved by, nearest first: a few earlier, up to two weeks later. */
const SHIFTS = [-1, 1, -2, 2, -3, 3, 4, 5, 6, 7, 8, 10, 12, 14];

/**
 * Same length, other dates: for a search that found no car. The nearest period before and the
 * nearest after that have at least one free car, with their number of cars. `earliest`: no
 * pick-up sooner than this. Read-only, like the search itself.
 */
export async function suggestFreePeriods(
  period: { start: Date; end: Date },
  earliest: Date,
  filter: { id?: string } = {},
): Promise<{ start: Date; end: Date; count: number }[]> {
  const now = new Date();
  const found = await Promise.all(
    SHIFTS.map(async (days) => {
      const move = (d: Date) => new Date(d.getTime() + days * 86_400_000);
      const moved = { start: move(period.start), end: move(period.end) };
      if (moved.start < earliest) return null;
      const count = await prisma.vehicle.count({
        where: { active: true, ...filter, ...freeDuring(moved, now) },
      });
      return count > 0 ? { ...moved, count, days } : null;
    }),
  );
  const free = found.filter((f) => f !== null);
  const picks = [free.find((f) => f.days < 0), ...free.filter((f) => f.days > 0)].filter(
    (f) => f !== undefined,
  );
  return picks.slice(0, 2).map(({ start, end, count }) => ({ start, end, count }));
}

export type VehicleBlocker =
  | { kind: "hold"; hold: VehicleHold }
  | { kind: "out"; reference: string }
  | { kind: "majorDamage" }
  | { kind: "booking"; reference: string; start: Date; end: Date | null }
  | { kind: "appointment"; appointment: string; start: Date; end: Date };

/**
 * Why isVehicleFree says no, for the agency (owner request: "not available" alone left staff
 * guessing). Same rules, read one by one; empty when the car is free.
 */
export async function vehicleBlockers(
  vehicleId: string,
  period: { start: Date; end: Date | null },
  { history = false }: { history?: boolean } = {},
): Promise<VehicleBlocker[]> {
  const now = new Date();
  const { holding, bookingOverlap, appointmentOverlap } = periodRules(period, now);
  const v = await prisma.vehicle.findUnique({
    where: { id: vehicleId },
    select: {
      inService: true,
      holdReason: true,
      bookings: {
        where: { AND: [holding, bookingOverlap] },
        select: { reference: true, startAt: true, endAt: true, holdUntil: true },
        orderBy: { startAt: "asc" },
        take: 5,
      },
      appointments: {
        where: appointmentOverlap,
        select: { kind: true, startAt: true, endAt: true },
        orderBy: { startAt: "asc" },
        take: 5,
      },
    },
  });
  if (!v) return [];
  const blockers: VehicleBlocker[] = [];
  if (!history) {
    const [out, damage] = await Promise.all([
      prisma.booking.findFirst({
        // Same rule as operationalVehicle: picked up, not brought back.
        where: {
          vehicleId,
          status: "CONFIRMED",
          inspections: { some: { kind: "PICKUP" }, none: { kind: "RETURN" } },
        },
        select: { reference: true },
      }),
      prisma.damage.count({ where: { vehicleId, repairId: null, severity: "MAJOR" } }),
    ]);
    if (!v.inService) blockers.push({ kind: "hold", hold: v.holdReason ?? "WAITING" });
    if (out) blockers.push({ kind: "out", reference: out.reference });
    if (damage > 0) blockers.push({ kind: "majorDamage" });
  }
  for (const b of v.bookings) {
    blockers.push({
      kind: "booking",
      reference: b.reference,
      start: b.startAt,
      end: b.endAt ?? b.holdUntil,
    });
  }
  for (const a of v.appointments) {
    blockers.push({ kind: "appointment", appointment: a.kind, start: a.startAt, end: a.endAt });
  }
  return blockers;
}

/**
 * What a loan without an end (SAV) would have to come back before: the next booking or
 * appointment of the car after its start, shown on the agency summary. Null: nothing planned.
 */
export async function nextCommitment(vehicleId: string, start: Date) {
  const now = new Date();
  const { holding } = periodRules({ start, end: null }, now);
  const [booking, appointment] = await Promise.all([
    prisma.booking.findFirst({
      where: { vehicleId, startAt: { gt: start }, ...holding },
      select: { reference: true, startAt: true },
      orderBy: { startAt: "asc" },
    }),
    prisma.vehicleAppointment.findFirst({
      where: { vehicleId, startAt: { gt: start } },
      select: { kind: true, startAt: true },
      orderBy: { startAt: "asc" },
    }),
  ]);
  if (appointment && (!booking || appointment.startAt < booking.startAt)) {
    return { at: appointment.startAt, appointment: appointment.kind, reference: null };
  }
  return booking ? { at: booking.startAt, appointment: null, reference: booking.reference } : null;
}

/**
 * Cars a booking could move to (owner request, changeBookingVehicle): free on its period by the
 * search's own rule, its current car left out. The change re-checks it under lock.
 */
export function listReplacementVehicles(
  period: { start: Date; end: Date | null },
  currentVehicleId: string,
) {
  return prisma.vehicle.findMany({
    where: {
      active: true,
      id: { not: currentVehicleId },
      ...freeDuring(period, new Date()),
    },
    select: { id: true, brand: true, model: true, plate: true, dailyRateCents: true },
    orderBy: [{ brand: "asc" }, { model: "asc" }, { plate: "asc" }],
  });
}

/**
 * The cars the agency can book now (owner request: only those in the agency booking form). With a
 * period: free on it, by the search's own rule (an open end holds from the start on, SAV).
 * Without: fit to go out today (operationalVehicle) and not on hire right now. Technical inspection valid until the return.
 * Brand and model, then plate (owner request: two alike cars told apart by their plate).
 */
export function listBookableVehicles(period: { start: Date; end: Date | null } | null) {
  const now = new Date();
  // The technical inspection must cover the return (the day the car leaves for an open end,
  // today without dates): the same rule blocks the keys (inspectionCovers).
  const lastDay = new Date(`${agencyToday(period?.end ?? period?.start ?? now)}T00:00:00Z`);
  return prisma.vehicle.findMany({
    where: {
      active: true,
      // No dates yet: a car on hire at this time is not offered either, even when its handover was
      // not recorded (owner request 2026-12-28).
      ...(period
        ? freeDuring(period, now)
        : {
            ...operationalVehicle(),
            bookings: {
              none: { status: "CONFIRMED", startAt: { lte: now }, AND: [holdsAfter(now)] },
            },
          }),
      OR: [{ technicalInspectionDueOn: null }, { technicalInspectionDueOn: { gte: lastDay } }],
    },
    orderBy: [{ brand: "asc" }, { model: "asc" }, { plate: "asc" }],
  });
}

/**
 * The cars a rental typed in afterwards (D28) can be for: the active fleet, whatever its state
 * today, less the cars out now. A car late on its return showed as free there (owner request
 * 2026-12-28): its return is recorded first.
 */
export function listPaperVehicles() {
  return prisma.vehicle.findMany({
    where: { active: true, bookings: { none: outNow } },
    orderBy: [{ brand: "asc" }, { model: "asc" }, { plate: "asc" }],
  });
}

/** Combinations that actually exist in the active fleet: an empty filter is never offered. */
export function listFleetOptions(): Promise<FleetOption[]> {
  return prisma.vehicle.findMany({
    where: { active: true },
    distinct: ["fuel", "category", "transmission"],
    select: { fuel: true, category: true, transmission: true },
  });
}

/** Lowest daily rate of each category of the active fleet, cheapest category first (home). */
export async function listCategoryPrices(): Promise<
  { category: VehicleCategory; fromCents: number; count: number }[]
> {
  const rows = await prisma.vehicle.groupBy({
    by: ["category"],
    where: { active: true },
    _min: { dailyRateCents: true },
    _count: { _all: true },
  });
  return rows
    .map((r) => ({
      category: r.category,
      fromCents: r._min.dailyRateCents ?? 0,
      count: r._count._all,
    }))
    .sort((a, b) => a.fromCents - b.fromCents);
}

/** Vehicles shown in the home carousel. */
const SHOWCASE_LIMIT = 12;

export type ShowcaseVehicle = {
  id: string;
  brand: string;
  model: string;
  imageUrl: string | null;
  dailyRateCents: number;
  category: VehicleCategory;
  fuel: FuelType;
  transmission: Transmission;
  seats: number;
};

/**
 * Home carousel: vehicles free on `period`, categories taken in turn (cheapest first in
 * each) so that one cheap category does not fill the whole carousel. Same availability rule
 * as the search.
 */
export async function listShowcase(period: { start: Date; end: Date }): Promise<ShowcaseVehicle[]> {
  const free = await listAvailableVehicles({ period }); // sorted by price
  const byCategory = new Map<VehicleCategory, typeof free>();
  for (const v of free) byCategory.set(v.category, [...(byCategory.get(v.category) ?? []), v]);
  const queues = [...byCategory.values()];
  const picked: typeof free = [];
  for (let round = 0; picked.length < SHOWCASE_LIMIT && picked.length < free.length; round++) {
    for (const q of queues) if (q[round] && picked.length < SHOWCASE_LIMIT) picked.push(q[round]);
  }
  return picked.map(
    ({ id, brand, model, imageUrl, dailyRateCents, category, fuel, transmission, seats }) => ({
      id,
      brand,
      model,
      imageUrl,
      dailyRateCents,
      category,
      fuel,
      transmission,
      seats,
    }),
  );
}

/** Returns null for unknown or malformed ids (a non-UUID would make Postgres throw). */
// cache(): the car page reads it twice per request (title and body), one query.
export const getActiveVehicle = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  return prisma.vehicle.findFirst({ where: { id, active: true } });
});

/** Back office list, active or not, narrowed by the filters of the page (all by default). */
export function listAllVehicles(filter: Partial<AdminVehicleFilter> = {}) {
  // The state quick filters (rented, at the garage…) are applied by the page, which computes
  // each car's state: here only what the database narrows cheaply.
  const { q, category, fuel, transmission } = filter;
  // "ab123cd", "AB 123" also find the stored "AB-123-CD".
  const plate = q ? platePattern(q) : null;
  return prisma.vehicle.findMany({
    where: {
      retiredAt: null, // retired cars: listRetiredVehicles, below the list
      category,
      fuel,
      transmission,
      ...(q && {
        OR: [
          { brand: { contains: q, mode: "insensitive" } },
          { model: { contains: q, mode: "insensitive" } },
          { plate: { contains: q, mode: "insensitive" } },
          ...(plate ? [{ plate: { contains: plate } }] : []),
        ],
      }),
    },
    orderBy: [{ brand: "asc" }, { model: "asc" }, { plate: "asc" }],
    include: {
      // Open damage (not linked to a repair yet), shown in the admin list.
      _count: { select: { damages: { where: { repairId: null } } } },
      // Open damages by severity: the list says when one keeps the car in.
      damages: { where: { repairId: null }, select: { severity: true } },
      // At the garage right now (an appointment running): the "at the garage" badge.
      appointments: {
        where: { startAt: { lte: new Date() }, endAt: { gt: new Date() } },
        select: { id: true, kind: true, endAt: true },
        take: 1,
      },
      // Out with a customer now (same rule as operationalVehicle): the "rented" badge.
      bookings: {
        where: {
          status: "CONFIRMED",
          inspections: { some: { kind: "PICKUP" }, none: { kind: "RETURN" } },
        },
        select: { id: true, reference: true, endAt: true },
        take: 1,
      },
    },
  });
}

/** Any vehicle, active or not, for the back office edit form. Null for unknown or malformed ids. */
export async function getVehicle(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  return prisma.vehicle.findUnique({ where: { id } });
}

/**
 * Staff sets what keeps the car in (D49): waiting after a return, garage, technical inspection,
 * unavailable, out of order; null puts it back in service. False when it already was in that
 * state (double click, another tab). Switching reasons keeps the date it went out of service.
 * Pass `tx` to write it with the change that causes it (return report).
 */
export async function setVehicleHold(
  vehicleId: string,
  hold: VehicleHold | null,
  tx: Prisma.TransactionClient = prisma,
) {
  const { count } = await tx.vehicle.updateMany({
    where: hold
      ? { id: vehicleId, OR: [{ holdReason: null }, { holdReason: { not: hold } }] }
      : { id: vehicleId, inService: false },
    data: hold
      ? { inService: false, holdReason: hold }
      : { inService: true, holdReason: null, outOfServiceSince: null },
  });
  if (count === 1 && hold) {
    await tx.vehicle.updateMany({
      where: { id: vehicleId, outOfServiceSince: null },
      data: { outOfServiceSince: new Date() },
    });
  }
  return count === 1;
}

/**
 * Shown on the site or not (Vehicle.active), from the state dialog. A car that left the fleet
 * stays hidden (restore it instead). Returns whether it changed.
 */
export async function setVehicleVisible(vehicleId: string, visible: boolean) {
  const { count } = await prisma.vehicle.updateMany({
    where: { id: vehicleId, retiredAt: null, active: !visible },
    data: { active: visible },
  });
  return count === 1;
}

export type SaveVehicleResult = { ok: true; id: string } | { ok: false; error: VehicleFormError };

const isPlateTaken = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/**
 * Creates a vehicle, or updates it when `id` is given. No delete: bookings and the vehicle
 * file point to it, so a vehicle leaving the fleet is deactivated (hidden from customers).
 * Existing bookings of a deactivated vehicle stay as they are.
 */
export async function saveVehicle(input: VehicleInput, id?: string): Promise<SaveVehicleResult> {
  try {
    // A retired car stays hidden whatever its form says (restoreVehicle first).
    const retired = id
      ? (await prisma.vehicle.findUnique({ where: { id }, select: { retiredAt: true } }))?.retiredAt
      : null;
    const vehicle = id
      ? await prisma.vehicle.update({
          where: { id },
          data: retired ? { ...input, active: false } : input,
          select: { id: true },
        })
      : await prisma.vehicle.create({ data: input, select: { id: true } });
    return { ok: true, id: vehicle.id };
  } catch (e) {
    // The unique index decides: no read-then-write race between two admins.
    if (isPlateTaken(e)) return { ok: false, error: "plateTaken" };
    throw e;
  }
}

/**
 * New daily rate of a vehicle, from its page. Bookings already taken keep the rate copied on
 * them: only later quotes change. Returns the previous rate, null if the vehicle is unknown.
 */
export async function setDailyRate(vehicleId: string, dailyRateCents: number) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.vehicle.findUnique({
      where: { id: vehicleId },
      select: { dailyRateCents: true },
    });
    if (!before) return null;
    await tx.vehicle.update({ where: { id: vehicleId }, data: { dailyRateCents } });
    return before.dailyRateCents;
  });
}
