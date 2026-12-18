import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { makeCustomer, makeVehicle, resetDatabase } from "@/test/db";
import { runRetention } from "./retention";

// The scheduled purge (docs/legal.md section 4): what goes, and what stays, at a fixed "now".

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

let serial = 0;

/** A finished rental of `userId`, from `start` to `end`. */
async function pastBooking(
  userId: string,
  start: string,
  end: string,
  data: Partial<Parameters<typeof prisma.booking.create>[0]["data"]> = {},
) {
  const car = await makeVehicle();
  serial++;
  return prisma.booking.create({
    data: {
      reference: `LOC-RT${String(serial).padStart(4, "0")}`,
      vehicleId: car.id,
      userId,
      startAt: new Date(start),
      endAt: new Date(end),
      status: "COMPLETED",
      totalCents: 10000,
      dailyRateCents: 4000,
      depositCents: 0,
      ...data,
    } as Parameters<typeof prisma.booking.create>[0]["data"],
    select: { id: true },
  });
}

async function invoiceFor(bookingId: string, issuedAt: string) {
  serial++;
  await prisma.invoice.create({
    data: {
      number: `F-RT-${String(serial).padStart(6, "0")}`,
      bookingId,
      issuedAt: new Date(issuedAt),
      totalCents: 10000,
      netCents: 9217,
      vatCents: 783,
      vatRateBp: 850,
      content: {},
    },
  });
}

async function orderScan(bookingId: string, createdAt: string) {
  serial++;
  await prisma.scannedDocument.create({
    data: {
      kind: "SERVICE_ORDER",
      storageKey: `scans/test/${serial}.pdf`,
      pageCount: 1,
      sizeBytes: 1000,
      bookingId,
      createdByName: "Agency",
      createdAt: new Date(createdAt),
    },
  });
}

describe("partner order forms (D40)", () => {
  it("stay as long as the partner's invoice they back", async () => {
    const { id: userId } = await makeCustomer();
    const partner = {
      billedToPartner: true,
      serviceOrderNumber: "BC-1",
      partnerVehiclePlate: "AB-123-CD",
    };
    // Scanned in December, invoiced in January: the invoice belongs to the next year.
    const late = await pastBooking(userId, "2026-12-20T06:00:00Z", "2027-01-05T06:00:00Z", partner);
    await orderScan(late.id, "2026-12-20T06:00:00Z");
    await invoiceFor(late.id, "2027-01-05T06:00:00Z");
    // Scanned and invoiced the same year.
    const early = await pastBooking(
      userId,
      "2026-06-01T06:00:00Z",
      "2026-06-10T06:00:00Z",
      partner,
    );
    await orderScan(early.id, "2026-06-01T06:00:00Z");
    await invoiceFor(early.id, "2026-06-10T06:00:00Z");

    // Early 2037: the 2026 invoices are past their 10 years, the 2027 ones are not.
    const report = await runRetention(new Date("2037-03-01T00:00:00Z"), { dryRun: true });
    expect(report.invoices).toBe(1);
    expect(report.scans).toBe(1);
  });
});

describe("archived accounts", () => {
  it("lose every identifying text of their bookings", async () => {
    const { id: userId } = await makeCustomer();
    const booking = await pastBooking(userId, "2026-02-01T06:00:00Z", "2026-02-05T06:00:00Z", {
      driverName: "Jean Test",
      driverAddress: "1 rue de Paris",
      driverBirthDate: new Date("1985-05-01T00:00:00Z"),
      driverLicenseNumber: "LIC-1",
      driverIdNumber: "ID-1",
      cancelNote: "Appeler au 0692",
      customerNote: "Hôtel du Port, chambre 12",
      flightNumber: "UU975",
      partnerVehiclePlate: "AB-123-CD",
      partnerRepairOrder: "OR-77",
      dailyRateNote: "Client fidèle M. Test",
    });
    await prisma.user.update({
      where: { id: userId },
      data: { deletedAt: new Date("2026-03-01") },
    });

    const report = await runRetention(new Date("2037-03-01T00:00:00Z"));
    expect(report.archivedAccounts).toBe(1);
    expect(
      await prisma.booking.findUniqueOrThrow({
        where: { id: booking.id },
        select: {
          driverName: true,
          driverAddress: true,
          driverBirthDate: true,
          driverLicenseNumber: true,
          driverIdNumber: true,
          cancelNote: true,
          customerNote: true,
          flightNumber: true,
          partnerVehiclePlate: true,
          partnerRepairOrder: true,
          dailyRateNote: true,
        },
      }),
    ).toEqual({
      driverName: null,
      driverAddress: null,
      driverBirthDate: null,
      driverLicenseNumber: null,
      driverIdNumber: null,
      cancelNote: null,
      customerNote: null,
      flightNumber: null,
      partnerVehiclePlate: null,
      partnerRepairOrder: null,
      dailyRateNote: null,
    });
  });
});
