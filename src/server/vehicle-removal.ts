import "server-only";
import { prisma } from "@/lib/prisma";
import { deleteVehiclePhoto } from "./vehicle-photos";

// Taking a car out of the fleet for good (staff with the FLEET right).
// - Never rented: deleted (added by mistake, duplicate). Its appointments go with it.
// - Rented at least once: its bookings, contracts and invoices must be kept (docs/legal.md
//   section 4) and point to it, so it is retired instead: hidden from the site, the planning,
//   the alerts and the fleet list (Vehicle.retiredAt), still shown on its old documents, and
//   restorable.

export type VehicleRemovalError =
  "unknownVehicle" | "hasBookings" | "hasHistory" | "hasDiscounts" | "openBookings";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: VehicleRemovalError };

/** What the vehicle page offers: delete (never rented), retire, or restore (already retired). */
export async function vehicleRemovalKind(
  vehicleId: string,
): Promise<"delete" | "retire" | "restore" | null> {
  const vehicle = await prisma.vehicle.findUnique({
    where: { id: vehicleId },
    select: { retiredAt: true, _count: { select: { bookings: true } } },
  });
  if (!vehicle) return null;
  if (vehicle.retiredAt) return "restore";
  return vehicle._count.bookings > 0 ? "retire" : "delete";
}

/** A car never rented, without damage or repair on file: deleted with its appointments. */
export async function deleteVehicle(vehicleId: string): Promise<Result<{ plate: string }>> {
  const result = await prisma.$transaction(async (tx) => {
    // Same lock as createBooking: no booking can slip in while the car is being deleted.
    await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId}::uuid FOR UPDATE`;
    const vehicle = await tx.vehicle.findUnique({
      where: { id: vehicleId },
      select: {
        plate: true,
        imageUrl: true,
        _count: {
          select: { bookings: true, damages: true, repairs: true, discounts: true, scans: true },
        },
      },
    });
    if (!vehicle) return { ok: false as const, error: "unknownVehicle" as const };
    const c = vehicle._count;
    if (c.bookings > 0) return { ok: false as const, error: "hasBookings" as const };
    // Supplier invoices scanned for it are accounting records: retire the car instead.
    if (c.damages > 0 || c.repairs > 0 || c.scans > 0)
      return { ok: false as const, error: "hasHistory" as const };
    if (c.discounts > 0) return { ok: false as const, error: "hasDiscounts" as const };
    await tx.vehicleAppointment.deleteMany({ where: { vehicleId } });
    await tx.vehicle.delete({ where: { id: vehicleId } });
    return { ok: true as const, plate: vehicle.plate, imageUrl: vehicle.imageUrl };
  });
  if (!result.ok) return result;
  await deleteVehiclePhoto(result.imageUrl); // after the commit: a failed delete keeps the car
  return { ok: true, plate: result.plate };
}

/**
 * A car with rentals behind it leaves the fleet: hidden everywhere, kept for its documents.
 * Refused while it is booked or out (PENDING / CONFIRMED); its appointments to come are cancelled.
 */
export async function retireVehicle(vehicleId: string, now: Date): Promise<Result> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId}::uuid FOR UPDATE`;
    const vehicle = await tx.vehicle.findUnique({
      where: { id: vehicleId },
      select: { retiredAt: true },
    });
    if (!vehicle || vehicle.retiredAt)
      return { ok: false as const, error: "unknownVehicle" as const };
    const open = await tx.booking.count({
      where: { vehicleId, status: { in: ["PENDING", "CONFIRMED"] } },
    });
    if (open > 0) return { ok: false as const, error: "openBookings" as const };
    // Garage, inspection… to come: pointless for a car leaving the fleet (owner request).
    await tx.vehicleAppointment.deleteMany({ where: { vehicleId, startAt: { gt: now } } });
    await tx.vehicleAppointment.updateMany({
      where: { vehicleId, startAt: { lte: now }, endAt: { gt: now } },
      data: { endAt: now },
    });
    await tx.vehicle.update({
      where: { id: vehicleId },
      data: { retiredAt: now, active: false },
    });
    return { ok: true as const };
  });
}

/** Back in the fleet, still hidden from the site: staff shows it again from its form. */
export async function restoreVehicle(vehicleId: string): Promise<Result> {
  const { count } = await prisma.vehicle.updateMany({
    where: { id: vehicleId, retiredAt: { not: null } },
    data: { retiredAt: null },
  });
  return count === 1 ? { ok: true } : { ok: false, error: "unknownVehicle" };
}

/** Retired cars, newest first, for the bottom of the fleet list. */
export function listRetiredVehicles() {
  return prisma.vehicle.findMany({
    where: { retiredAt: { not: null } },
    select: { id: true, brand: true, model: true, plate: true, year: true, retiredAt: true },
    orderBy: { retiredAt: "desc" },
  });
}
