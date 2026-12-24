import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { paperRentalsClient } from "./agency-clients";
import { createBooking } from "./bookings";

// A rental already under way on paper (D28) asks for no driver detail (owner request 2026-12-10).

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("paper rental", () => {
  it("is saved for a customer with a name only", async () => {
    const staff = await prisma.user.create({
      data: { name: "Staff", email: "staff@example.test", role: "ADMIN" },
      select: { id: true },
    });
    const { id } = await prisma.user.create({
      data: { name: "Name Only", email: "name-only@example.test" },
      select: { id: true },
    });
    const car = await makeVehicle();
    const period = { start: inDays(-2), end: inDays(2) };
    const terms = { termsVersion: TERMS.version, termsAcceptedAt: new Date() };

    const paper = await createBooking(
      id,
      car.id,
      period,
      summaryTotal(car, period),
      {
        ...terms,
        createdByStaffName: "Staff",
        paper: {
          readings: {
            pickup: { mileageKm: 12000, fuelEighths: 8, licenseChecked: true },
            dropoff: null,
          },
          staffId: staff.id,
        },
      },
      "fr",
      new Date(),
    );
    expect(paper.ok).toBe(true);
  });

  it("is saved with the car and its dates only, under the shared file", async () => {
    const staff = await prisma.user.create({
      data: { name: "Staff", email: "staff@example.test", role: "ADMIN" },
      select: { id: true },
    });
    const car = await makeVehicle();
    const clientId = await paperRentalsClient("Paper rentals", "fr");
    // The same file each time.
    expect(await paperRentalsClient("Other", "fr")).toBe(clientId);
    const result = await createBooking(
      clientId,
      car.id,
      { start: inDays(-5), end: inDays(-1) },
      0, // no price shown: not compared
      {
        termsVersion: TERMS.version,
        termsAcceptedAt: new Date(),
        createdByStaffName: "Staff",
        paper: {
          readings: {
            pickup: { mileageKm: null, fuelEighths: null, licenseChecked: true },
            dropoff: { mileageKm: null, fuelEighths: null },
          },
          staffId: staff.id,
        },
      },
      "fr",
      new Date(),
    );
    if (!result.ok) throw new Error(result.error);
    const saved = await prisma.booking.findUniqueOrThrow({
      where: { id: result.booking.id },
      select: { status: true, inspections: { select: { kind: true, mileageKm: true } } },
    });
    expect(saved.status).toBe("COMPLETED");
    expect(saved.inspections.map((i) => i.mileageKm)).toEqual([null, null]);
  });
});
