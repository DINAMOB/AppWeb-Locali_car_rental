import "server-only";
import { endsAfter, holdsAfter } from "@/lib/open-end";
import type { Prisma } from "@/generated/prisma/client";
import type { AppointmentInput } from "@/lib/appointments";
import { prisma } from "@/lib/prisma";
import { expireStaleBookings } from "./bookings";

// Vehicle appointments (technical inspection, insurance, garage…). They block bookings, but
// live in their own table, so no single exclusion constraint covers "booking vs appointment".
// Both writers take a row lock on the vehicle first (lockVehicle), then check the other
// table: two concurrent writes on the same car are serialised and cannot both pass.

type Tx = Prisma.TransactionClient;

/** Blocks other booking/appointment writes on this vehicle until the transaction ends. */
export async function lockVehicle(tx: Tx, vehicleId: string) {
  await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId}::uuid FOR UPDATE`;
}

/**
 * A booking picked up and not brought back, whatever its planned end: its car is out. PENDING too:
 * a courtesy car typed in from paper leaves before its order form arrives (D40).
 */
export const outNow = {
  status: { in: ["PENDING" as const, "CONFIRMED" as const] },
  inspections: { some: { kind: "PICKUP" as const }, none: { kind: "RETURN" as const } },
};

/**
 * Who has the car, for every "rented" badge and count (D79): out (outNow), or a rental under way
 * whose handover was not recorded. One rule, so no screen says "available" when another says
 * "rented". Read the oldest first: a car not brought back is still with its last customer.
 */
export const onHire = (now: Date) => ({
  OR: [
    outNow,
    {
      startAt: { lte: now },
      inspections: { none: { kind: "RETURN" as const } },
      AND: [
        holdsAfter(now),
        {
          OR: [
            { status: "CONFIRMED" as const },
            { status: "PENDING" as const, billedToPartner: true },
          ],
        },
      ],
    },
  ],
});

/**
 * The car is at the agency and fit to go out: put back in service by staff after its last
 * return, no rental picked up and not brought back (whatever its planned end: a late car stays
 * out), no open major damage. Pass the booking being extended,
 * whose car is out by definition.
 */
export const operationalVehicle = (exceptBookingId?: string) => ({
  AND: [
    { retiredAt: null }, // out of the fleet for good (src/server/vehicle-removal.ts)
    // Out by the booking being extended: in service again only after its return.
    ...(exceptBookingId ? [] : [{ inService: true }]),
    {
      bookings: {
        none: {
          ...outNow,
          ...(exceptBookingId && { id: { not: exceptBookingId } }),
        },
      },
    },
    { damages: { none: { repairId: null, severity: "MAJOR" as const } } },
  ],
});

export async function isVehicleOperational(tx: Tx, vehicleId: string) {
  return (await tx.vehicle.count({ where: { id: vehicleId, ...operationalVehicle() } })) === 1;
}

/** An appointment overlaps [start, end): same rule as Booking_no_overlap, back to back allowed. */
export async function hasAppointmentOverlap(tx: Tx, vehicleId: string, start: Date, end: Date) {
  const count = await tx.vehicleAppointment.count({
    where: { vehicleId, startAt: { lt: end }, endAt: { gt: start } },
  });
  return count > 0;
}

/**
 * Hold of a loan without an end (SAV) starting at `start`: until the next booking or appointment
 * of the car, or null (nothing planned: held for good). Read under lockVehicle, so nothing slips
 * in between; Booking_no_overlap then checks the bookings with it.
 */
export async function openEndHold(
  tx: Tx,
  vehicleId: string,
  start: Date,
  exceptBookingId?: string,
) {
  const [booking, appointment] = await Promise.all([
    tx.booking.findFirst({
      where: {
        vehicleId,
        status: { in: ["PENDING", "CONFIRMED"] },
        startAt: { gt: start },
        ...(exceptBookingId && { id: { not: exceptBookingId } }),
      },
      select: { startAt: true },
      orderBy: { startAt: "asc" },
    }),
    tx.vehicleAppointment.findFirst({
      where: { vehicleId, startAt: { gt: start } },
      select: { startAt: true },
      orderBy: { startAt: "asc" },
    }),
  ]);
  const dates = [booking?.startAt, appointment?.startAt].filter((d): d is Date => !!d);
  return dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
}

export type CreateAppointmentResult =
  { ok: true; id: string } | { ok: false; error: "bookingConflict"; references: string[] };

/**
 * Staff books the vehicle out. Refused when a PENDING or CONFIRMED booking overlaps: staff
 * cancels or moves it first (the customer must be told), it is never silently overridden.
 */
export async function createAppointment(
  adminId: string,
  vehicleId: string,
  input: AppointmentInput,
  now: Date,
): Promise<CreateAppointmentResult> {
  await expireStaleBookings(now); // an unpaid, expired booking does not hold the slot
  return prisma.$transaction(async (tx) => {
    await lockVehicle(tx, vehicleId);
    const conflicts = await tx.booking.findMany({
      where: {
        vehicleId,
        status: { in: ["PENDING", "CONFIRMED"] },
        startAt: { lt: input.endAt },
        // A courtesy car lent without an end (SAV) holds the car until its reception, or until
        // the next booking or appointment planned when it was lent (holdUntil).
        ...holdsAfter(input.startAt),
      },
      select: { reference: true },
      orderBy: { startAt: "asc" },
    });
    if (conflicts.length > 0) {
      return {
        ok: false as const,
        error: "bookingConflict" as const,
        references: conflicts.map((b) => b.reference),
      };
    }
    const created = await tx.vehicleAppointment.create({
      data: { ...input, vehicleId, createdById: adminId },
      select: { id: true },
    });
    return { ok: true as const, id: created.id };
  });
}

/**
 * Changes an appointment: kind, dates, notes (owner request 2026-12-24: an "Unavailable" left too
 * long blocked every booking). Past or running ones too. Same rule as a new one: refused over a
 * PENDING or CONFIRMED booking. Returns the vehicle for the audit log.
 */
export async function updateAppointment(
  appointmentId: string,
  input: AppointmentInput,
  now: Date,
): Promise<
  | { ok: true; vehicleId: string }
  | { ok: false; error: "bookingConflict" | "invalidForm"; references?: string[] }
> {
  await expireStaleBookings(now);
  const found = await prisma.vehicleAppointment.findUnique({
    where: { id: appointmentId },
    select: { vehicleId: true },
  });
  if (!found) return { ok: false, error: "invalidForm" };
  const { vehicleId } = found;
  return prisma.$transaction(async (tx) => {
    await lockVehicle(tx, vehicleId);
    const conflicts = await tx.booking.findMany({
      where: {
        vehicleId,
        status: { in: ["PENDING", "CONFIRMED"] },
        startAt: { lt: input.endAt },
        ...holdsAfter(input.startAt),
      },
      select: { reference: true },
      orderBy: { startAt: "asc" },
    });
    if (conflicts.length > 0) {
      return {
        ok: false as const,
        error: "bookingConflict" as const,
        references: conflicts.map((b) => b.reference),
      };
    }
    await tx.vehicleAppointment.update({ where: { id: appointmentId }, data: input });
    return { ok: true as const, vehicleId };
  });
}

/** One appointment, for its edit dialog (the vehicle checked by the caller). */
export function getAppointment(appointmentId: string, vehicleId: string) {
  return prisma.vehicleAppointment.findFirst({
    where: { id: appointmentId, vehicleId },
    select: { id: true, kind: true, startAt: true, endAt: true, notes: true },
  });
}

/** Returns what was deleted (for the audit log), or null if it no longer exists. */
export async function deleteAppointment(appointmentId: string) {
  const found = await prisma.vehicleAppointment.findUnique({
    where: { id: appointmentId },
    select: { id: true, vehicleId: true, kind: true, startAt: true },
  });
  if (!found) return null;
  await prisma.vehicleAppointment.delete({ where: { id: appointmentId } });
  return found;
}

/**
 * Ends now an appointment under way (state dialog: the car came back early). Its start stays,
 * so the history keeps it. Returns what was ended, or null if it is not running any more.
 */
export async function endAppointmentNow(appointmentId: string, vehicleId: string, now: Date) {
  const found = await prisma.vehicleAppointment.findFirst({
    where: { id: appointmentId, vehicleId, startAt: { lt: now }, endAt: { gt: now } },
    select: { id: true, kind: true, endAt: true },
  });
  if (!found) return null;
  await prisma.vehicleAppointment.update({ where: { id: found.id }, data: { endAt: now } });
  return found;
}

/** What occupies one vehicle in [from, to): bookings that hold or held it, and appointments. */
export async function getVehicleCalendar(vehicleId: string, from: Date, to: Date, now: Date) {
  await expireStaleBookings(now);
  const overlap = { startAt: { lt: to }, endAt: { gt: from } };
  const [bookings, appointments, upcoming, upcomingBookings, out] = await Promise.all([
    prisma.booking.findMany({
      where: {
        vehicleId,
        status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] },
        startAt: { lt: to },
        ...endsAfter(from),
      },
      select: {
        id: true,
        reference: true,
        status: true,
        startAt: true,
        endAt: true,
        user: { select: { name: true } },
      },
      orderBy: { startAt: "asc" },
    }),
    prisma.vehicleAppointment.findMany({
      where: { vehicleId, ...overlap },
      select: { id: true, kind: true, startAt: true, endAt: true, notes: true },
      orderBy: { startAt: "asc" },
    }),
    // Management list: everything not over yet, whatever month is displayed.
    prisma.vehicleAppointment.findMany({
      where: { vehicleId, endAt: { gt: now } },
      select: {
        id: true,
        kind: true,
        startAt: true,
        endAt: true,
        notes: true,
        createdBy: { select: { name: true } },
      },
      orderBy: { startAt: "asc" },
    }),
    // Bookings that still hold the car (running or to come), whatever month is displayed.
    prisma.booking.findMany({
      where: { vehicleId, status: { in: ["PENDING", "CONFIRMED"] }, ...endsAfter(now) },
      select: {
        id: true,
        reference: true,
        status: true,
        startAt: true,
        endAt: true,
        user: { select: { name: true } },
      },
      orderBy: { startAt: "asc" },
    }),
    // Who has the car now, even past its planned return (then in none of the lists above).
    prisma.booking.findFirst({
      where: { vehicleId, ...onHire(now) },
      orderBy: { startAt: "asc" },
      select: {
        id: true,
        reference: true,
        status: true,
        startAt: true,
        endAt: true,
        user: { select: { name: true } },
      },
    }),
  ]);
  return { bookings, appointments, upcoming, upcomingBookings, out };
}
