import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { createBooking } from "./bookings";
import {
  purgeTestBooking,
  purgeTestVehicle,
  setBookingTestData,
  setVehicleTestData,
} from "./test-data";

// One booking marked as test data (D48): purged on its own, its customer and car stay.

type Car = Awaited<ReturnType<typeof makeVehicle>>;

async function book(userId: string, car: Car, start: Date, end: Date) {
  const result = await createBooking(
    userId,
    car.id,
    { start, end },
    summaryTotal(car, { start, end }),
    { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
    "fr",
    new Date(),
  );
  if (!result.ok) throw new Error(result.error);
  return result.booking;
}

let developer: { id: string; name: string };

beforeEach(async () => {
  await resetDatabase();
  const dev = await makeCustomer();
  developer = { id: dev.id, name: "Dev" };
});

afterAll(() => prisma.$disconnect());

describe("purgeTestBooking", () => {
  it("deletes a marked booking and its contract, never its customer or car", async () => {
    const customer = await makeCustomer();
    const car = await makeVehicle();
    const kept = await book(customer.id, car, inDays(5), inDays(7));
    const test = await book(customer.id, car, inDays(10), inDays(12));
    expect(await setBookingTestData(developer, test.id, true)).toBe(true);

    const result = await purgeTestBooking(developer, test.id);
    expect(result).toMatchObject({ ok: true, counts: { bookings: 1, contracts: 1 } });
    expect(await prisma.booking.findUnique({ where: { id: test.id } })).toBeNull();
    expect(await prisma.rentalContract.count({ where: { bookingId: test.id } })).toBe(0);
    // The rest is untouched: the customer, the car, the customer's other booking.
    expect(await prisma.user.count({ where: { id: customer.id } })).toBe(1);
    expect(await prisma.vehicle.count({ where: { id: car.id } })).toBe(1);
    expect(await prisma.booking.count({ where: { id: kept.id } })).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { action: "testData.purge", targetId: test.id } }),
    ).toBe(1);
  });

  it("refuses a booking that is not marked, and deletes nothing", async () => {
    const booking = await book(
      (await makeCustomer()).id,
      await makeVehicle(),
      inDays(5),
      inDays(7),
    );
    expect(await purgeTestBooking(developer, booking.id)).toEqual({
      ok: false,
      error: "notTestData",
    });
    expect(await prisma.booking.count({ where: { id: booking.id } })).toBe(1);
  });

  it("a marked booking of a real customer no longer blocks the purge of a test car", async () => {
    const customer = await makeCustomer();
    const car = await makeVehicle();
    const booking = await book(customer.id, car, inDays(5), inDays(7));
    await setVehicleTestData(developer, car.id, true);
    expect(await purgeTestVehicle(developer, car.id)).toMatchObject({
      ok: false,
      error: "realBookings",
    });
    await setBookingTestData(developer, booking.id, true);
    expect(await purgeTestVehicle(developer, car.id)).toMatchObject({ ok: true });
    expect(await prisma.user.count({ where: { id: customer.id } })).toBe(1);
  });
});
