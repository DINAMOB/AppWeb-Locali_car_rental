import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { OPEN_END } from "@/lib/open-end";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { createAppointment, endAppointmentNow, updateAppointment } from "./appointments";
import { createBooking } from "./bookings";

// Changing an appointment (owner request 2026-12-24): an "Unavailable" left too long is
// shortened, never moved over a customer's booking.

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("appointment without a known end", () => {
  it("holds the car for good, refused over a booking to come, until it is ended", async () => {
    const admin = await makeCustomer();
    const customer = await makeCustomer();
    const car = await makeVehicle();
    const now = new Date();
    const open = {
      kind: "UNAVAILABLE" as const,
      startAt: inDays(-1),
      endAt: OPEN_END,
      notes: null,
    };
    const made = await createAppointment(admin.id, car.id, open, now);
    if (!made.ok) throw new Error(made.error);
    const book = () => {
      const period = { start: inDays(20), end: inDays(22) };
      return createBooking(
        customer.id,
        car.id,
        period,
        summaryTotal(car, period),
        { termsVersion: TERMS.version, termsAcceptedAt: now },
        "fr",
        now,
      );
    };
    expect((await book()).ok).toBe(false);
    expect(await endAppointmentNow(made.id, car.id, now)).not.toBeNull();
    const booked = await book();
    if (!booked.ok) throw new Error(booked.error);
    expect(await createAppointment(admin.id, car.id, { ...open, startAt: now }, now)).toEqual({
      ok: false,
      error: "bookingConflict",
      references: [booked.booking.reference],
    });
  });
});

describe("updateAppointment", () => {
  it("shortens an appointment, refused over a booking", async () => {
    const admin = await makeCustomer();
    const customer = await makeCustomer();
    const car = await makeVehicle();
    const now = new Date();
    const made = await createAppointment(
      admin.id,
      car.id,
      { kind: "UNAVAILABLE", startAt: inDays(1), endAt: inDays(3), notes: null },
      now,
    );
    if (!made.ok) throw new Error(made.error);
    const period = { start: inDays(5), end: inDays(7) };
    const booked = await createBooking(
      customer.id,
      car.id,
      period,
      summaryTotal(car, period),
      { termsVersion: TERMS.version, termsAcceptedAt: now },
      "fr",
      now,
    );
    if (!booked.ok) throw new Error(booked.error);

    const longer = {
      kind: "UNAVAILABLE" as const,
      startAt: inDays(1),
      endAt: inDays(6),
      notes: null,
    };
    const refused = await updateAppointment(made.id, longer, now);
    expect(refused).toEqual({
      ok: false,
      error: "bookingConflict",
      references: [booked.booking.reference],
    });

    const shorter = {
      kind: "REPAIR" as const,
      startAt: inDays(1),
      endAt: inDays(2),
      notes: "garage",
    };
    expect(await updateAppointment(made.id, shorter, now)).toEqual({ ok: true, vehicleId: car.id });
    const saved = await prisma.vehicleAppointment.findUniqueOrThrow({ where: { id: made.id } });
    expect([saved.kind, saved.endAt.getTime(), saved.notes]).toEqual([
      "REPAIR",
      inDays(2).getTime(),
      "garage",
    ]);
  });
});
