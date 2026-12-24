import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import {
  createBooking,
  expireStaleBookings,
  getDriverProfile,
  guestBookingExpiry,
  listAllBookings,
} from "./bookings";
import { isVehicleFree } from "./vehicles";

// Audit 2026-12-16: what one online account may hold (fleet blocking), guest bookings on an
// existing account, courtesy cars waiting for their order form, paper rentals over history.

type Car = Awaited<ReturnType<typeof makeVehicle>>;

const terms = () => ({ termsVersion: TERMS.version, termsAcceptedAt: new Date() });

function book(userId: string, car: Car, start: Date, end: Date, extra = {}) {
  return createBooking(
    userId,
    car.id,
    { start, end },
    summaryTotal(car, { start, end }),
    { ...terms(), ...extra },
    "fr",
    new Date(),
  );
}

/** A booking without an account on this user's address, waiting for its link (D37). */
async function bookAsGuest(userId: string, car: Car, start: Date, end: Date) {
  const { name, ...driver } = await getDriverProfile(userId);
  return book(userId, car, start, end, {
    expiresAt: guestBookingExpiry(new Date(), start),
    driver: { name, ...driver },
  });
}

let customer: { id: string };
let cars: Car[];

beforeEach(async () => {
  await resetDatabase();
  customer = await makeCustomer();
  cars = await Promise.all([1, 2, 3, 4, 5].map(() => makeVehicle()));
});

afterAll(() => prisma.$disconnect());

describe("online quota (fleet blocking)", () => {
  it("counts confirmed bookings to come, not only PENDING ones", async () => {
    for (const car of cars.slice(0, RENTAL_POLICY.maxUpcomingOnlineBookings)) {
      expect((await book(customer.id, car, inDays(10), inDays(12))).ok).toBe(true);
    }
    expect(await book(customer.id, cars[4], inDays(10), inDays(12))).toEqual({
      ok: false,
      error: "tooManyUpcoming",
    });
  });

  it("never counts nor limits bookings taken by the agency", async () => {
    for (const car of cars.slice(0, 4)) {
      const staff = await book(customer.id, car, inDays(10), inDays(12), {
        createdByStaffName: "Agence",
      });
      expect(staff.ok).toBe(true);
    }
    expect((await book(customer.id, cars[4], inDays(10), inDays(12))).ok).toBe(true);
  });

  it("does not let guest bookings typed with a customer's address lock them out", async () => {
    expect((await bookAsGuest(customer.id, cars[0], inDays(10), inDays(12))).ok).toBe(true);
    // A second one on the same address waits for the first link.
    expect(await bookAsGuest(customer.id, cars[1], inDays(10), inDays(12))).toEqual({
      ok: false,
      error: "tooManyPending",
    });
    // The customer signed in still books.
    expect((await book(customer.id, cars[2], inDays(10), inDays(12))).ok).toBe(true);
  });

  it("refuses a rental too long or too far ahead online, never at the agency", async () => {
    const days = RENTAL_POLICY.maxOnlineRentalDays;
    expect(await book(customer.id, cars[0], inDays(2), inDays(3 + days))).toEqual({
      ok: false,
      error: "tooLong",
    });
    expect(await book(customer.id, cars[0], inDays(400), inDays(402))).toEqual({
      ok: false,
      error: "tooFarAhead",
    });
    const agency = { createdByStaffName: "Agence" };
    expect((await book(customer.id, cars[0], inDays(2), inDays(3 + days), agency)).ok).toBe(true);
    expect((await book(customer.id, cars[1], inDays(400), inDays(402), agency)).ok).toBe(true);
  });
});

describe("guest booking on an existing account", () => {
  it("is priced without the account's own discount, like the summary", async () => {
    await prisma.discount.create({
      data: { name: "Fidélité", percent: 15, userId: customer.id },
    });
    const guest = await bookAsGuest(customer.id, cars[0], inDays(10), inDays(12));
    expect(guest.ok).toBe(true);
    if (!guest.ok) return;
    expect(guest.booking.discountCents).toBe(0);
    expect(guest.booking.status).toBe("PENDING");
  });
});

describe("courtesy car waiting for its order form (D40)", () => {
  it("neither lapses nor frees the car after its pick-up time", async () => {
    await prisma.servicePartner.create({
      data: { companyName: "Partenaire", billingEmail: "sav@example.com", dailyRateCents: 3200 },
    });
    const start = new Date(Date.now() + 5 * 60_000);
    const loan = await createBooking(
      customer.id,
      cars[0].id,
      { start, end: inDays(5) },
      3200 * 5,
      {
        ...terms(),
        createdByStaffName: "Agence",
        partner: { orderNumber: null, plate: null, repairOrder: null },
      },
      "fr",
      new Date(),
    );
    if (!loan.ok) throw new Error(loan.error);
    expect(loan.booking.status).toBe("PENDING");
    // Two hours after its pick-up, the order form still not in.
    await prisma.booking.update({
      where: { id: loan.booking.id },
      data: { startAt: new Date(Date.now() - 2 * 3_600_000) },
    });
    expect(await expireStaleBookings(new Date())).toBe(0);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: loan.booking.id } });
    expect(row.status).toBe("PENDING");
    expect(await isVehicleFree(cars[0].id, { start: inDays(1), end: inDays(2) })).toBe(false);
  });

  it("an ordinary PENDING booking still lapses an hour after its pick-up", async () => {
    const guest = await bookAsGuest(customer.id, cars[0], inDays(1), inDays(2));
    if (!guest.ok) throw new Error(guest.error);
    await prisma.booking.update({
      where: { id: guest.booking.id },
      data: { startAt: new Date(Date.now() - 2 * 3_600_000), expiresAt: null },
    });
    expect(await expireStaleBookings(new Date())).toBe(1);
  });
});

describe("paper rental typed afterwards (D28)", () => {
  it("is refused over a rental already over on the same car", async () => {
    const staff = await prisma.user.create({
      data: { name: "Staff", email: "staff@example.test", role: "ADMIN" },
      select: { id: true },
    });
    const done = await book(customer.id, cars[0], inDays(2), inDays(4));
    if (!done.ok) throw new Error(done.error);
    await prisma.booking.update({
      where: { id: done.booking.id },
      data: { status: "COMPLETED", startAt: inDays(-8), endAt: inDays(-4) },
    });
    const paper = (start: Date, end: Date) =>
      book(customer.id, cars[0], start, end, {
        createdByStaffName: "Staff",
        paper: {
          readings: {
            pickup: { mileageKm: 12000, fuelEighths: 8, licenseChecked: true },
            dropoff: { mileageKm: 12500, fuelEighths: 8 },
          },
          staffId: staff.id,
        },
      });
    expect(await paper(inDays(-10), inDays(-6))).toEqual({ ok: false, error: "paperOverlap" });
    // Back to back is fine.
    expect((await paper(inDays(-4), inDays(-2))).ok).toBe(true);
  });

  it("records a courtesy car already out with no return date (D42)", async () => {
    const staff = await prisma.user.create({
      data: { name: "Staff", email: "staff@example.test", role: "ADMIN" },
      select: { id: true },
    });
    await prisma.servicePartner.create({
      data: { companyName: "Partenaire", billingEmail: "sav@example.com", dailyRateCents: 3200 },
    });
    const loan = await createBooking(
      customer.id,
      cars[0].id,
      { start: inDays(-3), end: null },
      0,
      {
        ...terms(),
        createdByStaffName: "Staff",
        paper: {
          readings: {
            pickup: { mileageKm: null, fuelEighths: null, licenseChecked: true },
            dropoff: null,
          },
          staffId: staff.id,
        },
        partner: { orderNumber: "BC-1", plate: "AB-123-CD", repairOrder: "OR-1" },
      },
      "fr",
      new Date(),
    );
    if (!loan.ok) throw new Error(loan.error);
    const saved = await prisma.booking.findUniqueOrThrow({
      where: { id: loan.booking.id },
      select: {
        status: true,
        endAt: true,
        billedToPartner: true,
        inspections: { select: { kind: true } },
      },
    });
    expect(saved).toMatchObject({ status: "CONFIRMED", endAt: null, billedToPartner: true });
    expect(saved.inspections).toEqual([{ kind: "PICKUP" }]);
    // Held until its reception: no other booking on this car.
    expect(await isVehicleFree(cars[0].id, { start: inDays(10), end: inDays(12) })).toBe(false);
  });

  it("refuses an open end on a paper rental that is not a courtesy car", async () => {
    const loan = await createBooking(
      customer.id,
      cars[0].id,
      { start: inDays(-3), end: null },
      0,
      {
        ...terms(),
        createdByStaffName: "Staff",
        paper: {
          readings: {
            pickup: { mileageKm: null, fuelEighths: null, licenseChecked: true },
            dropoff: null,
          },
          staffId: customer.id,
        },
      },
      "fr",
      new Date(),
    );
    expect(loan).toEqual({ ok: false, error: "invalidDates" });
  });
});

describe("listAllBookings", () => {
  it("keeps the date filter when a text search is typed", async () => {
    const old = await book(customer.id, cars[0], inDays(2), inDays(4));
    if (!old.ok) throw new Error(old.error);
    await prisma.booking.update({
      where: { id: old.booking.id },
      data: { status: "COMPLETED", startAt: inDays(-20), endAt: inDays(-18) },
    });
    const recent = await book(customer.id, cars[1], inDays(10), inDays(12));
    if (!recent.ok) throw new Error(recent.error);
    const { name } = await prisma.user.findUniqueOrThrow({ where: { id: customer.id } });
    const found = await listAllBookings({ q: name ?? "", from: inDays(0) });
    expect(found.map((b) => b.id)).toEqual([recent.booking.id]);
  });
});
