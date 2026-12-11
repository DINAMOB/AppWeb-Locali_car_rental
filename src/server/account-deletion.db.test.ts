import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { deleteVerifiedAccountNow, scheduleAccountDeletion } from "./account-deletion";
import { createBooking } from "./bookings";

// A verified account deleted now by the developer, without the 48 h.

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("deleteVerifiedAccountNow", () => {
  it("deletes a verified account with no rental at once", async () => {
    const { id } = await makeCustomer();
    expect(await deleteVerifiedAccountNow(id, new Date())).toEqual({ ok: true });
    expect(await prisma.user.findUnique({ where: { id } })).toBeNull();
  });

  it("also deletes one already scheduled", async () => {
    const { id } = await makeCustomer();
    expect((await scheduleAccountDeletion(id, new Date())).ok).toBe(true);
    expect(await deleteVerifiedAccountNow(id, new Date())).toEqual({ ok: true });
    expect(await prisma.user.findUnique({ where: { id } })).toBeNull();
  });

  it("refuses while a rental is open", async () => {
    const { id } = await makeCustomer();
    const car = await makeVehicle();
    const period = { start: inDays(3), end: inDays(5) };
    const booked = await createBooking(
      id,
      car.id,
      period,
      summaryTotal(car, period),
      { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
      "fr",
      new Date(),
    );
    expect(booked.ok).toBe(true);
    expect(await deleteVerifiedAccountNow(id, new Date())).toEqual({
      ok: false,
      error: "activeBooking",
    });
    expect(await prisma.user.findUnique({ where: { id } })).not.toBeNull();
  });

  it("leaves an unverified account to its own button", async () => {
    const { id } = await makeCustomer();
    await prisma.user.update({ where: { id }, data: { emailVerified: false } });
    expect(await deleteVerifiedAccountNow(id, new Date())).toEqual({
      ok: false,
      error: "notVerified",
    });
  });
});
