import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { isBookingOverlap } from "@/lib/booking-errors";
import { BOOKING_REFERENCE_PATTERN } from "@/lib/booking-reference";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { createAppointment } from "./appointments";
import { createBooking } from "./bookings";
import { extendByStaff } from "./extensions";

// What only the database decides (AGENTS.md, "Réservations : règle critique"): no two bookings of
// a car overlap, appointments block the car through the vehicle lock, and the errors Postgres
// raises are the ones the code recognises.

type Car = Awaited<ReturnType<typeof makeVehicle>>;

function book(
  userId: string,
  car: Car,
  start: Date,
  end: Date,
  newReference?: () => string,
  expectedTotalCents = summaryTotal(car, { start, end }),
) {
  const terms = { termsVersion: TERMS.version, termsAcceptedAt: new Date() };
  return createBooking(
    userId,
    car.id,
    { start, end },
    expectedTotalCents,
    terms,
    "fr",
    new Date(),
    newReference,
  );
}

function appointment(adminId: string, car: Car, startAt: Date, endAt: Date) {
  return createAppointment(
    adminId,
    car.id,
    { kind: "SERVICE", startAt, endAt, notes: null },
    new Date(),
  );
}

/** The error a write throws, to look at its shape. */
async function errorOf(write: Promise<unknown>): Promise<unknown> {
  try {
    await write;
  } catch (e) {
    return e;
  }
  throw new Error("The write was expected to fail");
}

let customer: { id: string };
let car: Car;

beforeEach(async () => {
  await resetDatabase();
  customer = await makeCustomer();
  car = await makeVehicle();
});

afterAll(() => prisma.$disconnect());

describe("createBooking", () => {
  it("books a free car: confirmed, with its reference and frozen contract", async () => {
    const result = await book(customer.id, car, inDays(10), inDays(13));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.booking.status).toBe("CONFIRMED");
    expect(result.booking.reference).toMatch(BOOKING_REFERENCE_PATTERN);
    expect(result.booking.totalCents).toBe(3 * car.dailyRateCents);
    const contract = await prisma.rentalContract.findUnique({
      where: { bookingId: result.booking.id },
    });
    expect(contract).not.toBeNull();
  });

  it("online, refuses a pick-up within 1 h 30 and accepts one just after", async () => {
    const hours = (h: number) => new Date(Date.now() + h * 3_600_000);
    const soon = await book(customer.id, car, hours(1), hours(25));
    expect(soon).toEqual({ ok: false, error: "startTooSoon" });
    const later = await book(customer.id, car, hours(1.6), hours(25.6));
    expect(later.ok).toBe(true);
  });

  it("refuses dates that overlap a booking of the same car", async () => {
    expect((await book(customer.id, car, inDays(10), inDays(13))).ok).toBe(true);
    // Neither the transaction's own checks (appointment, car out) apply here: "unavailable" can
    // only come from the 23P01 that Booking_no_overlap raised, recognised by isBookingOverlap.
    const other = await makeCustomer();
    expect(await book(other.id, car, inDays(12), inDays(15))).toEqual({
      ok: false,
      error: "unavailable",
    });
  });

  it("accepts back to back bookings and another car on the same dates", async () => {
    expect((await book(customer.id, car, inDays(10), inDays(13))).ok).toBe(true);
    expect((await book(customer.id, car, inDays(13), inDays(15))).ok).toBe(true);
    const second = await makeVehicle();
    expect((await book(customer.id, second, inDays(10), inDays(13))).ok).toBe(true);
  });

  it("lets a cancelled booking free its dates", async () => {
    const first = await book(customer.id, car, inDays(10), inDays(13));
    if (!first.ok) throw new Error(first.error);
    await prisma.booking.update({ where: { id: first.booking.id }, data: { status: "CANCELLED" } });
    expect((await book(customer.id, car, inDays(10), inDays(13))).ok).toBe(true);
  });

  it("gives the car to exactly one of two customers booking at the same time", async () => {
    const other = await makeCustomer();
    const results = await Promise.all([
      book(customer.id, car, inDays(10), inDays(13)),
      book(other.id, car, inDays(11), inDays(14)),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "unavailable" }]);
  });

  it("refuses a total that differs from the summary", async () => {
    const start = inDays(10);
    const end = inDays(13);
    const result = await book(customer.id, car, start, end, undefined, 1);
    expect(result).toEqual({ ok: false, error: "priceChanged" });
    expect(await prisma.booking.count()).toBe(0);
  });

  it("draws another reference when the first one is taken", async () => {
    const first = await book(customer.id, car, inDays(10), inDays(12));
    if (!first.ok) throw new Error(first.error);
    const draws = [first.booking.reference, "LOC-ABCDEF"];
    const second = await book(customer.id, car, inDays(20), inDays(22), () => draws.shift()!);
    expect(second.ok && second.booking.reference).toBe("LOC-ABCDEF");
  });
});

describe("constraints written by hand in the migrations", () => {
  async function aBooking() {
    const result = await book(customer.id, car, inDays(10), inDays(13));
    if (!result.ok) throw new Error(result.error);
    return result.booking;
  }

  it("Booking_no_overlap: moving an end over the next booking raises 23P01", async () => {
    const first = await aBooking();
    expect((await book(customer.id, car, inDays(13), inDays(15))).ok).toBe(true);
    const error = await errorOf(
      prisma.booking.update({ where: { id: first.id }, data: { endAt: inDays(14) } }),
    );
    expect(isBookingOverlap(error)).toBe(true);
  });

  it("Booking_endAt_after_startAt: the end stays after the start", async () => {
    const booking = await aBooking();
    await expect(
      prisma.booking.update({ where: { id: booking.id }, data: { endAt: booking.startAt } }),
    ).rejects.toThrow();
  });

  it("Booking_open_end_sav: only a courtesy car may have no end", async () => {
    const booking = await aBooking();
    await expect(
      prisma.booking.update({ where: { id: booking.id }, data: { endAt: null } }),
    ).rejects.toThrow();
  });
});

describe("appointments and bookings share the car", () => {
  it("an appointment blocks a booking on its dates, not next to them", async () => {
    expect((await appointment(customer.id, car, inDays(10), inDays(12))).ok).toBe(true);
    expect(await book(customer.id, car, inDays(11), inDays(14))).toEqual({
      ok: false,
      error: "unavailable",
    });
    expect((await book(customer.id, car, inDays(12), inDays(14))).ok).toBe(true);
  });

  it("a booking blocks an appointment, which names it", async () => {
    const booked = await book(customer.id, car, inDays(10), inDays(13));
    if (!booked.ok) throw new Error(booked.error);
    expect(await appointment(customer.id, car, inDays(12), inDays(14))).toEqual({
      ok: false,
      error: "bookingConflict",
      references: [booked.booking.reference],
    });
  });

  it("the vehicle lock lets only one of a booking and an appointment through", async () => {
    const [booked, blocked] = await Promise.all([
      book(customer.id, car, inDays(10), inDays(13)),
      appointment(customer.id, car, inDays(11), inDays(12)),
    ]);
    expect([booked.ok, blocked.ok].filter(Boolean)).toHaveLength(1);
  });
});

describe("extendByStaff", () => {
  async function aBooking() {
    const result = await book(customer.id, car, inDays(10), inDays(13));
    if (!result.ok) throw new Error(result.error);
    return result.booking;
  }

  it("moves the return and adds the days at the booking's rate", async () => {
    const booking = await aBooking();
    expect(await extendByStaff(booking.id, inDays(15), "Staff", new Date())).toEqual({ ok: true });
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.endAt).toEqual(inDays(15));
    expect(after.totalCents).toBe(5 * car.dailyRateCents);
    expect(await prisma.bookingExtension.count({ where: { bookingId: booking.id } })).toBe(1);
  });

  it("refuses days already booked by someone else", async () => {
    const booking = await aBooking();
    const other = await makeCustomer();
    expect((await book(other.id, car, inDays(14), inDays(16))).ok).toBe(true);
    expect(await extendByStaff(booking.id, inDays(15), "Staff", new Date())).toEqual({
      ok: false,
      error: "extensionUnavailable",
    });
  });

  it("refuses days taken by an appointment", async () => {
    const booking = await aBooking();
    expect((await appointment(customer.id, car, inDays(14), inDays(15))).ok).toBe(true);
    expect(await extendByStaff(booking.id, inDays(16), "Staff", new Date())).toEqual({
      ok: false,
      error: "extensionUnavailable",
    });
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.endAt).toEqual(inDays(13));
  });
});

describe("terms accepted by signing the contract (D85)", () => {
  const take = (createdByStaffName?: string) =>
    createBooking(
      customer.id,
      car.id,
      { start: inDays(1), end: inDays(3) },
      2 * car.dailyRateCents,
      { termsVersion: TERMS.version, termsAcceptedAt: null, createdByStaffName },
      "fr",
      new Date(),
    );

  it("records no acceptance for a booking taken by the agency", async () => {
    const taken = await take("Agence");
    expect(taken.ok && taken.booking).toMatchObject({
      termsVersion: TERMS.version,
      termsAcceptedAt: null,
      status: "CONFIRMED",
    });
  });

  it("refuses an online order without the acceptance", async () => {
    await expect(take()).rejects.toThrow("Terms not accepted");
  });
});

describe("courtesy car lent without an end (SAV)", () => {
  const staffTerms = {
    termsVersion: TERMS.version,
    termsAcceptedAt: new Date(),
    createdByStaffName: "Agence",
    partner: { orderNumber: "BC-1", plate: "AB-123-CD", repairOrder: "OR-1" },
  };
  const lend = (start: Date) =>
    createBooking(customer.id, car.id, { start, end: null }, 0, staffTerms, "fr", new Date());

  beforeEach(async () => {
    await prisma.servicePartner.create({
      data: { companyName: "Partenaire", billingEmail: "sav@example.com", dailyRateCents: 3200 },
    });
  });

  it("is lent when the car is booked later, held until that booking", async () => {
    const later = await book(customer.id, car, inDays(10), inDays(12));
    expect(later.ok).toBe(true);
    const loan = await lend(inDays(1));
    expect(loan.ok).toBe(true);
    if (!loan.ok) return;
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: loan.booking.id } });
    expect(row.holdUntil).toEqual(inDays(10));
    // Inside the hold: refused by Booking_no_overlap.
    expect(await book(customer.id, car, inDays(3), inDays(5))).toEqual({
      ok: false,
      error: "unavailable",
    });
  });

  it("holds the car for good when nothing is planned after it", async () => {
    const loan = await lend(inDays(1));
    expect(loan.ok).toBe(true);
    expect(await book(customer.id, car, inDays(30), inDays(32))).toEqual({
      ok: false,
      error: "unavailable",
    });
  });

  it("is refused when its start is taken", async () => {
    await book(customer.id, car, inDays(1), inDays(3));
    expect(await lend(inDays(2))).toEqual({ ok: false, error: "unavailable" });
  });

  it("may start up to 10 minutes ago at the agency", async () => {
    const loan = await lend(new Date(Date.now() - 5 * 60_000));
    expect(loan.ok).toBe(true);
  });
});
