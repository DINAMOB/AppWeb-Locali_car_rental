// Demo rentals in every situation the agency meets, dated around today so the dashboard, the
// planning and the lists all have something to show. Dev only (called by prisma/seed.ts).
// Created once: skipped when the demo customers already have bookings (`npm run db:reset` to
// start again from today's date).
import { hashPassword } from "better-auth/crypto";
import { generateBookingReference } from "../src/lib/booking-reference";
import { agencyYear, buildInvoiceContent, formatInvoiceNumber } from "../src/lib/invoice";
import { TEST_PASSWORD } from "../src/lib/test-accounts";
import { TERMS } from "../src/lib/terms";
import type { PrismaClient } from "../src/generated/prisma/client";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** La Réunion: UTC+4 all year. */
const AGENCY_OFFSET_H = 4;

/** `days` from today (agency calendar) at `hour` agency time. */
function at(days: number, hour: number): Date {
  const local = new Date(Date.now() + AGENCY_OFFSET_H * HOUR);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() + days * DAY + (hour - AGENCY_OFFSET_H) * HOUR);
}

const billedDays = (start: Date, end: Date) => Math.ceil((end.getTime() - start.getTime()) / DAY);

type Customer = {
  email: string;
  name: string;
  birthDate: string;
  licenseIssuedOn: string;
  city: string;
  verified: boolean;
  /** Booked without an account: no password yet. */
  guest?: boolean;
};

const CUSTOMERS: Customer[] = [
  {
    email: "marie.payet@example.com",
    name: "Marie Payet",
    birthDate: "1985-03-14",
    licenseIssuedOn: "2004-07-01",
    city: "Saint-Pierre",
    verified: true,
  },
  {
    email: "jean.hoarau@example.com",
    name: "Jean Hoarau",
    birthDate: "1978-11-02",
    licenseIssuedOn: "1997-05-20",
    city: "Saint-Paul",
    verified: true,
  },
  {
    email: "sophie.grondin@example.com",
    name: "Sophie Grondin",
    birthDate: "1992-08-23",
    licenseIssuedOn: "2011-09-15",
    city: "Le Tampon",
    verified: false,
  },
  {
    email: "lucas.techer@example.com",
    name: "Lucas Técher",
    birthDate: "2005-01-30",
    licenseIssuedOn: "2024-02-10",
    city: "Saint-André",
    verified: true,
  },
  {
    email: "nathalie.boyer@example.com",
    name: "Nathalie Boyer",
    birthDate: "1988-06-05",
    licenseIssuedOn: "2007-03-12",
    city: "Saint-Denis",
    verified: false,
    guest: true,
  },
];

/**
 * Last servicing of the demo cars, close to their odometer, so only the cars meant to show an
 * alert do: GE-115-AE (servicing overdue) and GE-121-AE (due soon). Run on every seed.
 */
const LAST_SERVICE_KM: Record<string, number> = {
  "GA-123-AA": 42_000,
  "GE-110-AE": 36_000,
  "GE-111-AE": 48_000,
  "GE-112-AE": 20_000,
  "GE-116-AE": 10_000,
  "GE-104-AE": 6_000,
  "GE-121-AE": 24_000,
};

export async function seedScenarios(prisma: PrismaClient, adminId: string, adminName: string) {
  for (const [plate, lastServiceKm] of Object.entries(LAST_SERVICE_KM)) {
    await prisma.vehicle.updateMany({ where: { plate }, data: { lastServiceKm } });
  }
  const marker = await prisma.booking.count({
    where: { user: { email: { in: CUSTOMERS.map((c) => c.email) } } },
  });
  if (marker > 0) return "scenarios already there";

  // --- Customers -------------------------------------------------------------------------
  const users: Record<
    string,
    { id: string; name: string; email: string; address: string; birthDate: Date; license: string }
  > = {};
  for (const [i, c] of CUSTOMERS.entries()) {
    const license = `9741${String(i + 1).padStart(8, "0")}`;
    const address = `${10 + i} rue du Front de Mer, 974${10 + i} ${c.city}`;
    const user = await prisma.user.upsert({
      where: { email: c.email },
      update: {},
      create: {
        email: c.email,
        name: c.name,
        role: "CLIENT",
        emailVerified: !c.guest,
        phone: `+262 692 ${String(10 + i).padStart(2, "0")} 20 0${i}`,
        birthDate: new Date(`${c.birthDate}T00:00:00Z`),
        addressLine: `${10 + i} rue du Front de Mer`,
        postalCode: `974${10 + i}`,
        city: c.city,
        country: "France",
        licenseNumber: license,
        idDocumentNumber: `ID${i}DEMO${i}`,
        licenseIssuedOn: new Date(`${c.licenseIssuedOn}T00:00:00Z`),
        licenseVerifiedAt: c.verified ? at(-30, 10) : null,
        licenseVerifiedById: c.verified ? adminId : null,
        licenseVerifiedByName: c.verified ? adminName : null,
        offersOptInAt: i % 2 === 0 ? at(-60, 12) : null,
      },
    });
    if (!c.guest && (await prisma.account.count({ where: { userId: user.id } })) === 0) {
      await prisma.account.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: "credential",
          password: await hashPassword(TEST_PASSWORD),
        },
      });
    }
    users[c.email] = {
      id: user.id,
      name: c.name,
      email: c.email,
      address,
      birthDate: new Date(`${c.birthDate}T00:00:00Z`),
      license,
    };
  }
  const [marie, jean, sophie, lucas, nathalie] = CUSTOMERS.map((c) => users[c.email]);

  // An archived (deleted) customer: the row stays for the contract and invoice of a past rental.
  const archived = await prisma.user.create({
    data: {
      email: `deleted-demo-${Date.now()}@deleted.invalid`,
      name: "Paul Rivière",
      role: "CLIENT",
      emailVerified: false,
      licenseNumber: "974199999999",
      deletedAt: at(-10, 9),
    },
  });

  const vehicle = (plate: string) => prisma.vehicle.findUniqueOrThrow({ where: { plate } });

  let invoiceNo = 0;
  const invoiceQueue: { issuedAt: Date; issue: () => Promise<void> }[] = [];
  async function nextInvoiceNumber(issuedAt: Date) {
    const year = agencyYear(issuedAt);
    const counter = await prisma.invoiceCounter.upsert({
      where: { year },
      create: { year, last: 1 },
      update: { last: { increment: 1 } },
    });
    invoiceNo++;
    return formatInvoiceNumber(year, counter.last);
  }

  type Options = {
    status: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
    deposit?: "NONE" | "ON_SITE" | "RELEASED";
    /** km at departure; set = the car was handed over (departure inspection). */
    pickupKm?: number;
    /** km at return; set = the car came back (return inspection). */
    returnKm?: number;
    /** Paid at the counter at departure: payment and invoice. */
    paid?: boolean;
    discountPercent?: number;
    discountId?: string;
    cancelReason?: string;
    expiresAt?: Date;
    staff?: boolean;
    youngDriver?: boolean;
  };

  async function book(
    customer: {
      id: string;
      name: string;
      email: string;
      address: string;
      birthDate: Date;
      license: string;
    },
    plate: string,
    startAt: Date,
    endAt: Date,
    o: Options,
  ) {
    const v = await vehicle(plate);
    const days = billedDays(startAt, endAt);
    const gross = days * v.dailyRateCents;
    const discountCents = o.discountPercent ? Math.round((gross * o.discountPercent) / 100) : 0;
    const totalCents = gross - discountCents;
    const deposit = o.deposit ?? "NONE";
    const booking = await prisma.booking.create({
      data: {
        reference: generateBookingReference(),
        vehicleId: v.id,
        userId: customer.id,
        startAt,
        endAt,
        status: o.status,
        totalCents,
        dailyRateCents: v.dailyRateCents,
        depositCents:
          o.youngDriver && v.youngDriverDepositCents ? v.youngDriverDepositCents : v.depositCents,
        youngDriver: o.youngDriver ?? false,
        depositStatus: deposit,
        depositHeldAt:
          deposit === "NONE" ? null : new Date(Math.min(startAt.getTime(), Date.now())),
        discountCents,
        discountPercent: o.discountPercent ?? null,
        discountId: o.discountId ?? null,
        cancelledAt: o.status === "CANCELLED" ? at(-1, 15) : null,
        cancelReason: o.cancelReason ?? null,
        driverName: customer.name,
        driverBirthDate: customer.birthDate,
        driverAddress: customer.address,
        driverLicenseNumber: customer.license,
        expiresAt: o.expiresAt ?? null,
        termsVersion: TERMS.version,
        termsAcceptedAt: new Date(startAt.getTime() - 5 * DAY),
        createdByStaffName: o.staff ? adminName : null,
        createdAt: new Date(Math.min(startAt.getTime() - 5 * DAY, Date.now())),
      },
    });
    if (o.pickupKm !== undefined) {
      await prisma.inspection.create({
        data: {
          bookingId: booking.id,
          kind: "PICKUP",
          mileageKm: o.pickupKm,
          fuelEighths: 8,
          licenseChecked: true,
          createdById: adminId,
          createdAt: startAt,
        },
      });
    }
    if (o.returnKm !== undefined) {
      await prisma.inspection.create({
        data: {
          bookingId: booking.id,
          kind: "RETURN",
          mileageKm: o.returnKm,
          fuelEighths: 6,
          createdById: adminId,
          createdAt: endAt,
        },
      });
    }
    if (o.paid) {
      const paidAt = startAt;
      await prisma.payment.create({
        data: {
          bookingId: booking.id,
          method: "CARD",
          amountCents: totalCents,
          paidAt,
          recordedById: adminId,
          recordedByName: adminName,
        },
      });
      // Issued later, in date order (invoice numbers follow the dates, as the law requires).
      invoiceQueue.push({
        issuedAt: paidAt,
        issue: async () => {
          const number = await nextInvoiceNumber(paidAt);
          const content = buildInvoiceContent({
            number,
            issuedAt: paidAt,
            seller: {
              name: null,
              legalForm: null,
              address: null,
              registration: null,
              vatNumber: null,
              email: null,
              phone: null,
            },
            buyer: { name: customer.name, email: customer.email, address: customer.address },
            booking: { reference: booking.reference, startAt, endAt },
            vehicle: { brand: v.brand, model: v.model, plate: v.plate },
            days,
            dailyRateCents: v.dailyRateCents,
            discount: o.discountPercent
              ? { percent: o.discountPercent, amountCents: discountCents }
              : null,
            totalCents,
            paymentMethod: "CARD",
          });
          await prisma.invoice.create({
            data: {
              number,
              bookingId: booking.id,
              issuedAt: paidAt,
              totalCents: content.totalCents,
              netCents: content.netCents,
              vatCents: content.vatCents,
              vatRateBp: content.vatRateBp,
              content,
            },
          });
        },
      });
    }
    return { ...booking, vehicle: v };
  }

  // --- Discounts -----------------------------------------------------------------------
  const longStay = await prisma.discount.create({
    data: {
      name: "Longue durée 7 jours et plus",
      percent: 15,
      minDays: 7,
      createdById: adminId,
      createdAt: at(-2, 9),
    },
  });
  await prisma.discount.upsert({
    where: { code: "BIENVENUE10" },
    update: {},
    create: { name: "Code de bienvenue", code: "BIENVENUE10", percent: 10, createdById: adminId },
  });
  await prisma.discount.create({
    data: {
      name: "Vacances d'hiver austral (terminée)",
      percent: 12,
      startsAt: at(-120, 0),
      endsAt: at(-60, 0),
      createdById: adminId,
    },
  });
  const loyalty = await prisma.discount.create({
    data: { name: "Fidélité Jean Hoarau", percent: 10, userId: jean.id, createdById: adminId },
  });

  // --- Today ---------------------------------------------------------------------------
  // Departure later today, deposit taken, keys not handed over yet.
  await book(marie, "GE-114-AE", at(0, 15), at(4, 15), { status: "CONFIRMED", deposit: "ON_SITE" });
  // Departure yesterday never done: late departure (customer did not show up yet).
  await book(jean, "GE-118-AE", at(-1, 9), at(3, 9), { status: "CONFIRMED", deposit: "ON_SITE" });
  // Return expected this evening: car out since 3 days.
  await book(jean, "GE-112-AE", at(-3, 9), at(0, 18), {
    status: "CONFIRMED",
    deposit: "ON_SITE",
    pickupKm: 21_400,
    paid: true,
  });

  // --- Cars out ------------------------------------------------------------------------
  // Ongoing rental, with an extension asked by the customer (2 more days).
  const ongoing = await book(marie, "GE-121-AE", at(-2, 10), at(4, 10), {
    status: "CONFIRMED",
    deposit: "ON_SITE",
    pickupKm: 33_050,
    paid: true,
  });
  await prisma.bookingExtension.create({
    data: {
      bookingId: ongoing.id,
      previousEndAt: ongoing.endAt!,
      newEndAt: new Date(ongoing.endAt!.getTime() + 2 * DAY),
      extraDays: 2,
      discountCents: 0,
      extraCents: 2 * ongoing.dailyRateCents,
      previousTotalCents: ongoing.totalCents,
      totalCents: ongoing.totalCents + 2 * ongoing.dailyRateCents,
      status: "REQUESTED",
    },
  });
  // Overdue: should have come back yesterday morning, still out (young driver).
  await book(lucas, "GE-115-AE", at(-4, 10), at(-1, 10), {
    status: "CONFIRMED",
    deposit: "ON_SITE",
    pickupKm: 18_200,
    paid: true,
    youngDriver: true,
  });

  // --- Coming bookings -----------------------------------------------------------------
  // In 3 days, no deposit yet, licence still to check.
  await book(sophie, "GE-113-AE", at(3, 9), at(6, 9), { status: "PENDING" });
  // Booked online without an account, waiting for the email confirmation (held 1 h).
  await book(nathalie, "GE-119-AE", at(10, 9), at(13, 9), {
    status: "PENDING",
    expiresAt: new Date(Date.now() + HOUR),
  });
  // Taken at the counter by the agency, deposit taken.
  await book(jean, "GE-125-AE", at(5, 8), at(8, 8), {
    status: "CONFIRMED",
    deposit: "ON_SITE",
    staff: true,
  });
  // With his personal discount; he asks to cancel.
  const toCancel = await book(jean, "GE-117-AE", at(14, 9), at(17, 9), {
    status: "CONFIRMED",
    deposit: "ON_SITE",
    discountPercent: 10,
    discountId: loyalty.id,
  });
  await prisma.cancellationRequest.create({
    data: { bookingId: toCancel.id, message: "Mon vol a été déplacé, je ne pourrai pas venir." },
  });
  // Booked before the long-stay offer came out: asks for it.
  const asks = await book(marie, "GE-122-AE", at(20, 9), at(28, 9), { status: "PENDING" });
  const offerCents = Math.round((asks.totalCents * 15) / 100);
  await prisma.discountRequest.create({
    data: {
      bookingId: asks.id,
      discountId: longStay.id,
      percent: 15,
      discountCents: offerCents,
      totalCents: asks.totalCents - offerCents,
      previousTotalCents: asks.totalCents,
    },
  });

  // --- Finished and cancelled ----------------------------------------------------------
  // Returned 5 days ago, a scratch noted, deposit released.
  const done = await book(marie, "GE-116-AE", at(-9, 9), at(-5, 17), {
    status: "COMPLETED",
    deposit: "RELEASED",
    pickupKm: 12_000,
    returnKm: 12_640,
    paid: true,
  });
  const doneReturn = await prisma.inspection.findFirstOrThrow({
    where: { bookingId: done.id, kind: "RETURN" },
  });
  await prisma.damage.create({
    data: {
      vehicleId: done.vehicleId,
      part: "REAR_BUMPER",
      markX: 140,
      markY: 410,
      description: "Rayure de 5 cm",
      severity: "MINOR",
      inspectionId: doneReturn.id,
      reportedById: adminId,
      reportedAt: done.endAt!,
    },
  });
  // Back this morning, not checked yet: out of service until the agency puts it back.
  const back = await book(jean, "GE-110-AE", at(-3, 9), at(0, 8), {
    status: "COMPLETED",
    deposit: "ON_SITE",
    pickupKm: 40_100,
    returnKm: 40_480,
    paid: true,
  });
  await prisma.vehicle.update({
    where: { id: back.vehicleId },
    data: { inService: false, holdReason: "WAITING", outOfServiceSince: back.endAt },
  });
  // Back with a major damage: immobilised until repaired.
  const crashed = await book(lucas, "GE-104-AE", at(-12, 9), at(-8, 9), {
    status: "COMPLETED",
    deposit: "ON_SITE",
    pickupKm: 8_000,
    returnKm: 8_350,
    paid: true,
    youngDriver: true,
  });
  const crashedReturn = await prisma.inspection.findFirstOrThrow({
    where: { bookingId: crashed.id, kind: "RETURN" },
  });
  await prisma.damage.create({
    data: {
      vehicleId: crashed.vehicleId,
      part: "FRONT_RIGHT_LIGHT",
      location: "Aile avant droite aussi",
      description: "Choc sur le phare et l'aile, phare cassé",
      severity: "MAJOR",
      inspectionId: crashedReturn.id,
      reportedById: adminId,
      reportedAt: crashed.endAt!,
    },
  });
  // Cancelled at the customer's request.
  await book(sophie, "GE-123-AE", at(6, 9), at(9, 9), {
    status: "CANCELLED",
    cancelReason: "customerRequest",
  });
  // No-show: lapsed without deposit.
  await book(nathalie, "GE-101-AE", at(-3, 9), at(-1, 9), {
    status: "CANCELLED",
    cancelReason: "lapsed",
  });
  // Rental of a customer who deleted their account since.
  await book(
    {
      id: archived.id,
      name: archived.name,
      email: archived.email,
      address: "Saint-Leu",
      birthDate: new Date("1970-01-01T00:00:00Z"),
      license: "974199999999",
    },
    "GE-111-AE",
    at(-40, 9),
    at(-36, 9),
    { status: "COMPLETED", deposit: "RELEASED", pickupKm: 50_000, returnKm: 50_420, paid: true },
  );

  // --- Fleet situations ----------------------------------------------------------------
  const i10 = await vehicle("GE-106-AE");
  await prisma.vehicleAppointment.create({
    data: {
      vehicleId: i10.id,
      kind: "SERVICE",
      startAt: at(0, 8),
      endAt: at(1, 17),
      notes: "Révision 30 000 km",
      createdById: adminId,
    },
  });
  const spring = await vehicle("GE-108-AE");
  await prisma.vehicleAppointment.create({
    data: {
      vehicleId: spring.id,
      kind: "TECHNICAL_INSPECTION",
      startAt: at(3, 8),
      endAt: at(3, 12),
      createdById: adminId,
    },
  });
  // Technical inspection overdue, servicing due soon.
  await prisma.vehicle.update({
    where: { plate: "GE-102-AE" },
    data: { technicalInspectionDueOn: new Date(at(-5, 12).toISOString().slice(0, 10)) },
  });
  await prisma.vehicle.update({
    where: { plate: "GE-103-AE" },
    data: { technicalInspectionDueOn: new Date(at(20, 12).toISOString().slice(0, 10)) },
  });
  // Hidden from the site (seasonal).
  await prisma.vehicle.update({ where: { plate: "GE-129-AE" }, data: { active: false } });

  invoiceQueue.sort((a, b) => a.issuedAt.getTime() - b.issuedAt.getTime());
  for (const invoice of invoiceQueue) await invoice.issue();

  return `scenarios: ${CUSTOMERS.length} customers, ${invoiceNo} invoices`;
}
