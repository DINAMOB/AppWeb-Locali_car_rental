import "server-only";
import { endOrOpen, endsAfter } from "@/lib/open-end";
import { cache } from "react";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { FleetOption, FuelType, Transmission, VehicleCategory } from "@/lib/rental-search";
import { prisma } from "@/lib/prisma";
import { operationalVehicle } from "./appointments";
import { expireStaleBookings } from "./bookings";
import { lapseCutoff } from "@/lib/booking-lapse";
import { agencyToday } from "@/lib/fleet-care";
import { platePattern } from "@/lib/admin-filters";
import type { AdminVehicleFilter } from "@/lib/admin-vehicle-filter";
import type { VehicleFormError, VehicleInput } from "@/lib/vehicle-form";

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
  /** end null: from the start on, for a courtesy car lent without an end (SAV). */
  period: { start: Date; end: Date | null },
  now: Date,
  exceptBookingId?: string,
  history = false,
) {
  const end = endOrOpen(period.end);
  const overlap = { startAt: { lt: end }, endAt: { gt: period.start } };
  // A courtesy car lent without an end (SAV) holds the car from its start on, like the constraint.
  const bookingOverlap = { startAt: { lt: end }, AND: [endsAfter(period.start)] };
  // A PENDING booking past its confirmation window or lapsed (expireStaleBookings) holds nothing,
  // even before it is cancelled.
  const holding = {
    OR: [
      { status: "CONFIRMED" as const },
      {
        status: "PENDING" as const,
        startAt: { gte: lapseCutoff(now) },
        OR: [{ expiresAt: null }, { expiresAt: { gte: now } }],
      },
    ],
  };
  return {
    // A rental already over (paper rental typed in afterwards, D28): today's state of the car
    // says nothing about that period.
    ...(history ? {} : operationalVehicle(exceptBookingId)),
    bookings: { none: { ...holding, ...bookingOverlap } },
    // Staff appointments (technical inspection, garage…) block the car as well.
    appointments: { none: overlap },
  };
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
    orderBy: [{ brand: "asc" }, { model: "asc" }],
  });
}

/**
 * The cars the agency can book now (owner request: only those in the agency booking form). With a
 * period: free on it, by the search's own rule (an open end holds from the start on, SAV).
 * Without: fit to go out today (operationalVehicle). Technical inspection valid until the return.
 * Cheapest first, as in the search.
 */
export function listBookableVehicles(period: { start: Date; end: Date | null } | null) {
  // The technical inspection must cover the return (the day the car leaves for an open end,
  // today without dates): the same rule blocks the keys (inspectionCovers).
  const lastDay = new Date(`${agencyToday(period?.end ?? period?.start ?? new Date())}T00:00:00Z`);
  return prisma.vehicle.findMany({
    where: {
      active: true,
      ...(period ? freeDuring(period, new Date()) : operationalVehicle()),
      OR: [{ technicalInspectionDueOn: null }, { technicalInspectionDueOn: { gte: lastDay } }],
    },
    orderBy: { dailyRateCents: "asc" },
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
    orderBy: [{ brand: "asc" }, { model: "asc" }],
    include: {
      // Open damage (not linked to a repair yet), shown in the admin list.
      _count: { select: { damages: { where: { repairId: null } } } },
      // Open damages by severity: the list says when one keeps the car in.
      damages: { where: { repairId: null }, select: { severity: true } },
      // At the garage right now (an appointment running): the "at the garage" badge.
      appointments: {
        where: { startAt: { lte: new Date() }, endAt: { gt: new Date() } },
        select: { kind: true, endAt: true },
        take: 1,
      },
      // Out with a customer now (same rule as operationalVehicle): the "rented" badge.
      bookings: {
        where: {
          status: "CONFIRMED",
          inspections: { some: { kind: "PICKUP" }, none: { kind: "RETURN" } },
        },
        select: { id: true, endAt: true },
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

/** Staff puts the car back in service after a return, or takes it out (cleaning, garage…). */
export async function setVehicleInService(vehicleId: string, inService: boolean) {
  const { count } = await prisma.vehicle.updateMany({
    where: { id: vehicleId, inService: !inService },
    data: { inService, outOfServiceSince: inService ? null : new Date() },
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
