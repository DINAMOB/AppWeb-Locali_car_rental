import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

// Options a customer may take with a car (D47, src/lib/rental-options.ts): the car's own and the
// global ones of the catalogue switched on for it. Only active ones are ever offered or accepted.

type Db = Prisma.TransactionClient | typeof prisma;

const optionFields = {
  id: true,
  name: true,
  description: true,
  dailyRateCents: true,
} as const;

export type OfferedOption = {
  id: string;
  name: string;
  description: string;
  dailyRateCents: number;
};

/** What this car offers right now: createBooking accepts exactly this set, nothing else. */
export function listVehicleOptions(vehicleId: string, db: Db = prisma): Promise<OfferedOption[]> {
  return db.rentalOption.findMany({
    where: {
      active: true,
      OR: [{ vehicleId }, { vehicleId: null, enabledOn: { some: { vehicleId } } }],
    },
    select: optionFields,
    // The car's own first (the roof tent of this Duster), then the catalogue's.
    orderBy: [{ vehicleId: { sort: "asc", nulls: "last" } }, { name: "asc" }],
  });
}

/** Offered options of several cars at once (the fleet list), by vehicle id. */
export async function listOptionsByVehicle(vehicleIds: string[]) {
  if (vehicleIds.length === 0) return new Map<string, OfferedOption[]>();
  const rows = await prisma.rentalOption.findMany({
    where: {
      active: true,
      OR: [
        { vehicleId: { in: vehicleIds } },
        { vehicleId: null, enabledOn: { some: { vehicleId: { in: vehicleIds } } } },
      ],
    },
    select: { ...optionFields, vehicleId: true, enabledOn: { select: { vehicleId: true } } },
    orderBy: { name: "asc" },
  });
  const byVehicle = new Map<string, OfferedOption[]>(vehicleIds.map((id) => [id, []]));
  for (const { vehicleId, enabledOn, ...option } of rows) {
    const ids = vehicleId ? [vehicleId] : enabledOn.map((e) => e.vehicleId);
    for (const id of ids) byVehicle.get(id)?.push(option);
  }
  return byVehicle;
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
      where: { vehicleId: null },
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

/** Catalogue page (FLEET): every global option, with how many cars offer it. */
export function listCatalogueOptions() {
  return prisma.rentalOption.findMany({
    where: { vehicleId: null },
    select: { ...optionFields, active: true, _count: { select: { enabledOn: true } } },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
}

export type OptionInput = { name: string; description: string; dailyRateCents: number };

/** A new option: the car's own (vehicleId) or in the catalogue (null). */
export function createRentalOption(vehicleId: string | null, input: OptionInput) {
  return prisma.rentalOption.create({ data: { ...input, vehicleId }, select: { id: true } });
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
) {
  const { count } = await prisma.rentalOption.updateMany({ where: { id, vehicleId }, data: input });
  return count === 1;
}

/** Switches a catalogue option on or off for one car. */
export async function setGlobalOptionOnVehicle(vehicleId: string, optionId: string, on: boolean) {
  const option = await prisma.rentalOption.findFirst({
    where: { id: optionId, vehicleId: null },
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
