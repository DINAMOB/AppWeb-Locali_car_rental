import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { OptionUnit } from "@/lib/rental-options";

// Options a customer may take with a car (D47, src/lib/rental-options.ts): the car's own and the
// global ones of the catalogue switched on for it, and the packages (D54: billed once, offered with
// every car). Only active ones are ever offered or accepted.

type Db = Prisma.TransactionClient | typeof prisma;

const optionFields = {
  id: true,
  name: true,
  description: true,
  dailyRateCents: true,
  unit: true,
} as const;

export type OfferedOption = {
  id: string;
  name: string;
  description: string;
  dailyRateCents: number;
  unit: OptionUnit;
};

/** What this car offers right now: createBooking accepts exactly this set, nothing else. */
export function listVehicleOptions(vehicleId: string, db: Db = prisma): Promise<OfferedOption[]> {
  return db.rentalOption.findMany({
    where: {
      active: true,
      OR: [
        { vehicleId },
        { vehicleId: null, unit: "DAY", enabledOn: { some: { vehicleId } } },
        // Packages: with every car, nothing to switch on.
        { vehicleId: null, unit: "RENTAL" },
      ],
    },
    select: optionFields,
    // The car's own first (the roof tent of this Duster), then the catalogue's, packages last.
    orderBy: [{ vehicleId: { sort: "asc", nulls: "last" } }, { unit: "asc" }, { name: "asc" }],
  });
}

/** Vehicle page (FLEET): the car's own options, active or not, and the catalogue with its switch. */
export async function getVehicleOptionsAdmin(vehicleId: string) {
  const [own, catalogue] = await Promise.all([
    prisma.rentalOption.findMany({
      where: { vehicleId },
      select: { ...optionFields, active: true },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    prisma.rentalOption.findMany({
      where: { vehicleId: null, unit: "DAY" },
      select: {
        ...optionFields,
        active: true,
        enabledOn: { where: { vehicleId }, select: { vehicleId: true } },
      },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
  ]);
  return {
    own,
    catalogue: catalogue.map(({ enabledOn, ...o }) => ({ ...o, enabled: enabledOn.length > 0 })),
  };
}

/** Catalogue page (FLEET): every global per-day option, with how many cars offer it. */
export function listCatalogueOptions() {
  return prisma.rentalOption.findMany({
    where: { vehicleId: null, unit: "DAY" },
    select: { ...optionFields, active: true, _count: { select: { enabledOn: true } } },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
}

/** Catalogue page (FLEET): the packages (D54), billed once per rental, with every car. */
export function listPackages() {
  return prisma.rentalOption.findMany({
    where: { vehicleId: null, unit: "RENTAL" },
    select: { ...optionFields, active: true },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
}

export type OptionInput = { name: string; description: string; dailyRateCents: number };

/**
 * A new option: the car's own (vehicleId) or in the catalogue (null). A package (RENTAL) is
 * always global: it is offered with every car.
 */
export function createRentalOption(
  vehicleId: string | null,
  input: OptionInput,
  unit: OptionUnit = "DAY",
) {
  return prisma.rentalOption.create({
    data: { ...input, vehicleId: unit === "RENTAL" ? null : vehicleId, unit },
    select: { id: true },
  });
}

/**
 * Edits an option. Bookings already taken keep their own copy (BookingOption): the new name or
 * price only applies to the next ones. `vehicleId` says where it belongs (null: catalogue), so a
 * form for one car never edits another's.
 */
export async function updateRentalOption(
  id: string,
  vehicleId: string | null,
  input: OptionInput & { active: boolean },
  unit: OptionUnit = "DAY",
) {
  // The unit in the filter: the packages form never edits a per-day option, nor the reverse.
  const { count } = await prisma.rentalOption.updateMany({
    where: { id, vehicleId, unit },
    data: input,
  });
  return count === 1;
}

/** Switches a catalogue option on or off for one car. */
export async function setGlobalOptionOnVehicle(vehicleId: string, optionId: string, on: boolean) {
  const option = await prisma.rentalOption.findFirst({
    where: { id: optionId, vehicleId: null, unit: "DAY" },
    select: { id: true },
  });
  if (!option) return false;
  if (on) {
    await prisma.vehicleRentalOption.upsert({
      where: { vehicleId_optionId: { vehicleId, optionId } },
      create: { vehicleId, optionId },
      update: {},
    });
  } else {
    await prisma.vehicleRentalOption.deleteMany({ where: { vehicleId, optionId } });
  }
  return true;
}
