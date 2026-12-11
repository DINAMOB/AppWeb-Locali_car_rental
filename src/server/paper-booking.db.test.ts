import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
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
});
