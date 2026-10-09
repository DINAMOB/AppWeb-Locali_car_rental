// Dev data. Idempotent: safe to run again (`npm run db:seed`).
// Never run against production: it creates accounts with known passwords.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { generateBookingReference } from "../src/lib/booking-reference";
import { TERMS } from "../src/lib/terms";
import { PrismaClient, type Role } from "../src/generated/prisma/client";

if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to seed with NODE_ENV=production");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const DEV_PASSWORD = "password123";

const vehicles = [
  {
    brand: "Renault",
    model: "Clio",
    year: 2023,
    plate: "GA-123-AA",
    category: "CITY",
    fuel: "PETROL",
    seats: 5,
    transmission: "MANUAL",
    dailyRateCents: 3500,
    depositCents: 80000,
  },
  {
    brand: "Peugeot",
    model: "e-208",
    year: 2024,
    plate: "GB-456-BB",
    category: "COMPACT",
    fuel: "ELECTRIC",
    seats: 5,
    transmission: "AUTOMATIC",
    dailyRateCents: 4200,
    depositCents: 90000,
  },
  {
    brand: "Dacia",
    model: "Duster",
    year: 2022,
    plate: "GC-789-CC",
    category: "SUV",
    fuel: "DIESEL",
    seats: 5,
    transmission: "MANUAL",
    dailyRateCents: 4800,
    depositCents: 100000,
  },
  {
    brand: "Renault",
    model: "Kangoo",
    year: 2023,
    plate: "GD-012-DD",
    category: "VAN",
    fuel: "DIESEL",
    seats: 2,
    transmission: "MANUAL",
    dailyRateCents: 6000,
    depositCents: 120000,
  },
] as const;

/** Creates a user with an email/password account, the way Better Auth stores it. */
async function upsertUser(email: string, name: string, role: Role, extra: object = {}) {
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name, role, emailVerified: true, ...extra },
  });
  const hasPassword = await prisma.account.count({
    where: { userId: user.id, providerId: "credential" },
  });
  if (!hasPassword) {
    await prisma.account.create({
      data: {
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        password: await hashPassword(DEV_PASSWORD),
      },
    });
  }
  return user;
}

async function main() {
  for (const v of vehicles) {
    await prisma.vehicle.upsert({ where: { plate: v.plate }, update: v, create: v });
  }

  await upsertUser("admin@example.com", "Admin Locali", "ADMIN");
  const client = await upsertUser("client@example.com", "Camille Test", "CLIENT", {
    phone: "+262 692 00 00 00",
    licenseNumber: "123456789012", // pending verification, shows in /admin/verifications
  });

  const clio = await prisma.vehicle.findUniqueOrThrow({ where: { plate: "GA-123-AA" } });
  if ((await prisma.booking.count({ where: { userId: client.id } })) === 0) {
    const start = new Date();
    start.setUTCDate(start.getUTCDate() + 7);
    start.setUTCHours(8, 0, 0, 0);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 3);
    await prisma.booking.create({
      data: {
        reference: generateBookingReference(),
        vehicleId: clio.id,
        userId: client.id,
        startAt: start,
        endAt: end,
        status: "CONFIRMED",
        totalCents: 3 * clio.dailyRateCents,
        termsVersion: TERMS.version,
        termsAcceptedAt: new Date(),
      },
    });
  }

  console.log(
    `Seed OK: ${vehicles.length} vehicles, admin@example.com + client@example.com (password: ${DEV_PASSWORD})`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
