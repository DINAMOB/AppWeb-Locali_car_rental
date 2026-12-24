// Helpers of the database tests (*.db.test.ts): an empty base before each test, and the rows a
// booking needs. Never imported by the app.
import { prisma } from "@/lib/prisma";
import { quoteRental } from "@/lib/rental-quote";

/** Empties every table but the migration history (TRUNCATE: fast, resets the counters). */
export async function resetDatabase() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"${t.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

let serial = 0;

/** A customer allowed to drive any car: 40 years old, licence held for 20 years. */
export async function makeCustomer() {
  serial++;
  return prisma.user.create({
    data: {
      name: `Driver ${serial}`,
      email: `driver${serial}@example.test`,
      emailVerified: true,
      phone: "+262692000000",
      birthDate: new Date("1985-05-01T00:00:00Z"),
      addressLine: "1 rue de Paris",
      postalCode: "97400",
      city: "Saint-Denis",
      country: "FR",
      licenseNumber: `LIC${serial}`,
      licenseIssuedOn: new Date("2005-06-01T00:00:00Z"),
    },
    select: { id: true },
  });
}

/** A car in service, 40 € a day. */
export async function makeVehicle() {
  serial++;
  return prisma.vehicle.create({
    data: {
      brand: "Test",
      model: "Car",
      year: 2024,
      plate: `TT-${String(serial).padStart(3, "0")}-TT`,
      category: "CITY",
      fuel: "PETROL",
      seats: 5,
      transmission: "MANUAL",
      dailyRateCents: 4000,
      depositCents: 80000,
    },
    select: { id: true, dailyRateCents: true, depositCents: true },
  });
}

/** The total the summary would show: no discount, no option. */
export const summaryTotal = (
  vehicle: { dailyRateCents: number; depositCents: number },
  period: { start: Date; end: Date },
) => quoteRental(vehicle, period, [], []).totalCents;

const DAY = 24 * 3_600_000;

/**
 * 06:00 UTC, `days` from today: far enough to book, the same every run of a test. 10:00 at the
 * agency, never at night: an online booking is confirmed at once (D62).
 */
export function inDays(days: number, hours = 0): Date {
  const today = new Date();
  today.setUTCHours(6, 0, 0, 0);
  return new Date(today.getTime() + days * DAY + hours * 3_600_000);
}
