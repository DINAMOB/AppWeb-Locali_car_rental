// Dev data. Idempotent: safe to run again (`npm run db:seed`).
// Never run against production: it creates accounts with known passwords.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { generateBookingReference } from "../src/lib/booking-reference";
import { TERMS } from "../src/lib/terms";
import { seedScenarios } from "./seed-scenarios";
import { TEST_ACCOUNTS, TEST_PASSWORD } from "../src/lib/test-accounts";
import {
  PrismaClient,
  type FuelType,
  type Role,
  type Transmission,
  type VehicleCategory,
} from "../src/generated/prisma/client";

if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to seed with NODE_ENV=production");
}
// Known passwords: local databases only (this machine or the docker compose "db" service).
const dbHost = new URL(process.env.DATABASE_URL ?? "postgres://localhost").hostname;
if (!["localhost", "127.0.0.1", "::1", "db"].includes(dbHost)) {
  throw new Error(`Refusing to seed a database on ${dbHost}: local databases only`);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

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

type Row = [
  brand: string,
  model: string,
  year: number,
  plate: string,
  category: VehicleCategory,
  fuel: FuelType,
  seats: number,
  transmission: Transmission,
  dailyRateCents: number,
  depositCents: number,
];

// Rest of the demo fleet: every category, fuel and gearbox, so the filters have something to show.
const moreVehicles: Row[] = [
  ["Renault", "Twingo", 2022, "GE-101-AE", "CITY", "PETROL", 4, "MANUAL", 2900, 70000],
  ["Peugeot", "108", 2021, "GE-102-AE", "CITY", "PETROL", 4, "MANUAL", 2800, 70000],
  ["Kia", "Picanto", 2023, "GE-103-AE", "CITY", "PETROL", 4, "AUTOMATIC", 3200, 70000],
  ["Toyota", "Aygo X", 2024, "GE-104-AE", "CITY", "PETROL", 4, "AUTOMATIC", 3300, 75000],
  ["Fiat", "500", 2023, "GE-105-AE", "CITY", "PETROL", 4, "MANUAL", 3100, 75000],
  ["Hyundai", "i10", 2023, "GE-106-AE", "CITY", "PETROL", 5, "MANUAL", 3000, 70000],
  ["Renault", "Zoe", 2022, "GE-107-AE", "CITY", "ELECTRIC", 5, "AUTOMATIC", 3900, 90000],
  ["Dacia", "Spring", 2024, "GE-108-AE", "CITY", "ELECTRIC", 4, "AUTOMATIC", 3400, 80000],
  ["Fiat", "500e", 2024, "GE-109-AE", "CITY", "ELECTRIC", 4, "AUTOMATIC", 4200, 90000],
  ["Volkswagen", "Polo", 2023, "GE-110-AE", "COMPACT", "PETROL", 5, "MANUAL", 3800, 85000],
  ["Seat", "Ibiza", 2022, "GE-111-AE", "COMPACT", "PETROL", 5, "MANUAL", 3600, 85000],
  ["Toyota", "Yaris", 2024, "GE-112-AE", "COMPACT", "PETROL", 5, "AUTOMATIC", 4100, 90000],
  ["Citroën", "C3", 2023, "GE-113-AE", "COMPACT", "DIESEL", 5, "MANUAL", 3700, 85000],
  ["Volkswagen", "Golf", 2023, "GE-114-AE", "COMPACT", "DIESEL", 5, "AUTOMATIC", 5200, 110000],
  ["Peugeot", "308", 2024, "GE-115-AE", "COMPACT", "DIESEL", 5, "AUTOMATIC", 5300, 110000],
  ["MG", "MG4", 2024, "GE-116-AE", "COMPACT", "ELECTRIC", 5, "AUTOMATIC", 5500, 120000],
  [
    "Renault",
    "Mégane E-Tech",
    2023,
    "GE-117-AE",
    "COMPACT",
    "ELECTRIC",
    5,
    "AUTOMATIC",
    5900,
    130000,
  ],
  ["Peugeot", "2008", 2024, "GE-118-AE", "SUV", "PETROL", 5, "AUTOMATIC", 5600, 120000],
  ["Renault", "Captur", 2023, "GE-119-AE", "SUV", "PETROL", 5, "MANUAL", 5200, 115000],
  ["Suzuki", "Jimny", 2022, "GE-120-AE", "SUV", "PETROL", 4, "MANUAL", 6200, 130000],
  ["Toyota", "RAV4", 2023, "GE-121-AE", "SUV", "PETROL", 5, "AUTOMATIC", 7500, 150000],
  ["Dacia", "Duster", 2024, "GE-122-AE", "SUV", "DIESEL", 5, "MANUAL", 5000, 110000],
  ["Hyundai", "Tucson", 2023, "GE-123-AE", "SUV", "DIESEL", 5, "AUTOMATIC", 7200, 150000],
  ["Kia", "Niro EV", 2023, "GE-124-AE", "SUV", "ELECTRIC", 5, "AUTOMATIC", 6900, 150000],
  ["Tesla", "Model Y", 2024, "GE-125-AE", "SUV", "ELECTRIC", 5, "AUTOMATIC", 9500, 200000],
  ["Dacia", "Jogger", 2024, "GE-126-AE", "MINIVAN", "PETROL", 7, "MANUAL", 6500, 130000],
  ["Citroën", "Berlingo XL", 2023, "GE-127-AE", "MINIVAN", "DIESEL", 7, "MANUAL", 6800, 130000],
  ["Volkswagen", "Touran", 2022, "GE-128-AE", "MINIVAN", "DIESEL", 7, "AUTOMATIC", 7900, 150000],
  ["Renault", "Kangoo E-Tech", 2024, "GE-129-AE", "VAN", "ELECTRIC", 2, "AUTOMATIC", 6500, 130000],
  ["Renault", "Trafic", 2023, "GE-130-AE", "VAN", "DIESEL", 3, "MANUAL", 8500, 160000],
];

const fleet = [
  ...vehicles,
  ...moreVehicles.map(
    ([
      brand,
      model,
      year,
      plate,
      category,
      fuel,
      seats,
      transmission,
      dailyRateCents,
      depositCents,
    ]) => ({
      brand,
      model,
      year,
      plate,
      category,
      fuel,
      seats,
      transmission,
      dailyRateCents,
      depositCents,
    }),
  ),
];

/** Creates a user with an email/password account, the way Better Auth stores it. */
async function upsertUser(
  email: string,
  name: string,
  role: Role,
  extra: object = {},
  update: object = {},
) {
  const user = await prisma.user.upsert({
    where: { email },
    update,
    create: { email, name, role, emailVerified: true, ...extra, ...update },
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
        password: await hashPassword(TEST_PASSWORD),
      },
    });
  }
  return user;
}

/**
 * Demo insurance, valid one year from today. The Kangoo has none, so the dashboard shows the
 * "insurance not filled in" alert.
 */
function demoInsurance(plate: string) {
  if (plate === "GD-012-DD") return {};
  const until = new Date();
  until.setUTCFullYear(until.getUTCFullYear() + 1);
  return {
    insurerName: "Assureur démo",
    insurancePolicyNumber: `DEMO-${plate}`,
    insuranceExcessCents: 100000,
    insuranceExpiresOn: new Date(until.toISOString().slice(0, 10)),
  };
}

/**
 * Rental options (D47): the Duster's own roof tent, and a baby seat from the catalogue switched on
 * for the Duster and the Clio. Created only when missing (by name), like the partner.
 */
async function seedRentalOptions() {
  const duster = await prisma.vehicle.findUniqueOrThrow({ where: { plate: "GC-789-CC" } });
  const clio = await prisma.vehicle.findUniqueOrThrow({ where: { plate: "GA-123-AA" } });
  if (!(await prisma.rentalOption.findFirst({ where: { vehicleId: duster.id } }))) {
    await prisma.rentalOption.create({
      data: {
        vehicleId: duster.id,
        name: "Tente de toit",
        description: "Tente 2 places montée sur le toit, échelle et matelas fournis.",
        dailyRateCents: 1500,
      },
    });
  }
  const seat =
    (await prisma.rentalOption.findFirst({ where: { vehicleId: null, name: "Siège bébé" } })) ??
    (await prisma.rentalOption.create({
      data: {
        name: "Siège bébé",
        description: "Siège auto homologué pour un enfant de 9 à 18 kg, installé avant le départ.",
        dailyRateCents: 500,
      },
    }));
  for (const vehicleId of [duster.id, clio.id]) {
    await prisma.vehicleRentalOption.upsert({
      where: { vehicleId_optionId: { vehicleId, optionId: seat.id } },
      update: {},
      create: { vehicleId, optionId: seat.id },
    });
  }
}

async function main() {
  for (const v of fleet) {
    const data = { ...v, ...demoInsurance(v.plate) };
    await prisma.vehicle.upsert({ where: { plate: v.plate }, update: data, create: data });
  }
  // The after-sales partner (D34): the SAV scenarios' receptions invoice it. Created only when
  // missing, so details typed in /admin/partner survive a new seed.
  await prisma.servicePartner.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      companyName: "Garage partenaire (démo)",
      address: "1 rue de l'Exemple, 97400 Saint-Denis",
      billingEmail: "sav@example.com",
      dailyRateCents: 2900,
    },
  });

  await seedRentalOptions();

  const [admin, customer, developer] = TEST_ACCOUNTS;
  // Developer account (/developer): problem reports and maintenance only, never staff.
  await upsertUser(developer.email, developer.name, developer.role, {}, { role: developer.role });
  // update: an older dev database had this account as ADMIN.
  const adminUser = await upsertUser(admin.email, admin.name, admin.role, {}, { role: admin.role });
  const client = await upsertUser(
    customer.email,
    customer.name,
    customer.role,
    {
      phone: "+262 692 00 00 00",
      licenseNumber: "123456789012", // pending verification, shows in /admin/verifications
      idDocumentNumber: "X4RTBPFW4",
    },
    // Complete and eligible driver details (src/lib/driver.ts), so the client can book.
    // Also written on existing databases; the licence itself is left as it is.
    {
      birthDate: new Date("1990-05-10T00:00:00Z"),
      addressLine: "12 rue de Paris",
      postalCode: "97400",
      city: "Saint-Denis",
      country: "France",
      licenseIssuedOn: new Date("2012-06-01T00:00:00Z"),
      licenseExpiresOn: null,
    },
  );

  // Optional personal test account (EMAIL_TEST_TO in .env): emails really reach its owner
  // once a real SMTP is configured. Left unverified to try the confirmation email.
  const testEmail = process.env.EMAIL_TEST_TO?.trim();
  const testUser = testEmail
    ? await upsertUser(testEmail, "Compte de test", "CLIENT", { emailVerified: false })
    : null;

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
        dailyRateCents: clio.dailyRateCents,
        depositCents: clio.depositCents,
        termsVersion: TERMS.version,
        termsAcceptedAt: new Date(),
      },
    });
  }

  // Finished rentals, so vehicles show star ratings and the rating stars can be tried
  // (null = left unrated on purpose). Created once: skipped when they already exist.
  const past: [userId: string, plate: string, daysAgo: number, stars: number | null][] = [
    [client.id, "GA-123-AA", 60, 5],
    [client.id, "GA-123-AA", 30, 4],
    [client.id, "GC-789-CC", 45, 4],
    [client.id, "GB-456-BB", 20, 5],
    [client.id, "GE-101-AE", 15, 3],
    [client.id, "GE-120-AE", 8, null],
    ...(testUser ? [[testUser.id, "GE-107-AE", 10, null] as [string, string, number, null]] : []),
  ];
  for (const [userId, plate, daysAgo, stars] of past) {
    const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { plate } });
    const startAt = new Date();
    startAt.setUTCDate(startAt.getUTCDate() - daysAgo);
    startAt.setUTCHours(6, 0, 0, 0); // 10:00 in Réunion
    const endAt = new Date(startAt);
    endAt.setUTCDate(endAt.getUTCDate() + 3);
    const exists = await prisma.booking.count({
      where: { userId, vehicleId: vehicle.id, status: "COMPLETED", endAt: { lt: new Date() } },
    });
    if (exists >= past.filter((p) => p[0] === userId && p[1] === plate).length) continue;
    const booking = await prisma.booking.create({
      data: {
        reference: generateBookingReference(),
        vehicleId: vehicle.id,
        userId,
        startAt,
        endAt,
        status: "COMPLETED",
        totalCents: 3 * vehicle.dailyRateCents,
        dailyRateCents: vehicle.dailyRateCents,
        depositCents: vehicle.depositCents,
        termsVersion: TERMS.version,
        termsAcceptedAt: startAt,
      },
    });
    if (stars) {
      await prisma.rating.create({ data: { bookingId: booking.id, vehicleId: vehicle.id, stars } });
    }
  }

  // Rentals in every situation (today's departures and returns, late, out, coming, requests…).
  console.log(await seedScenarios(prisma, adminUser.id, adminUser.name));

  console.log(
    `Seed OK: ${fleet.length} vehicles, admin@example.com + client@example.com + dev@example.com (password: ${TEST_PASSWORD})`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
