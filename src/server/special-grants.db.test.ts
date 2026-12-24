import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { createBooking, recordCounterPayment } from "./bookings";
import { hasSpecialGrant, setSpecialGrant } from "./staff-accounts";
import { deleteBookingForGood } from "./test-data";

// Special rights given by the developer (D64): deleting a booking for good.

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

async function staff(role: "ADMIN" | "DEVELOPER" | "CLIENT", email: string) {
  return prisma.user.create({ data: { name: role, email, role }, select: { id: true } });
}

describe("special grants", () => {
  it("only the grant given opens the deletion; never to a customer", async () => {
    const dev = await staff("DEVELOPER", "dev@example.test");
    const admin = await staff("ADMIN", "admin@example.test");
    const client = await staff("CLIENT", "client@example.test");
    expect(await hasSpecialGrant(dev.id, "DELETE_BOOKINGS")).toBe(true);
    expect(await hasSpecialGrant(admin.id, "DELETE_BOOKINGS")).toBe(false);
    expect(await setSpecialGrant(dev.id, admin.id, "DELETE_BOOKINGS", true)).toEqual({ ok: true });
    expect(await hasSpecialGrant(admin.id, "DELETE_BOOKINGS")).toBe(true);
    expect((await setSpecialGrant(dev.id, client.id, "DELETE_BOOKINGS", true)).ok).toBe(false);
    await setSpecialGrant(dev.id, admin.id, "DELETE_BOOKINGS", false);
    expect(await hasSpecialGrant(admin.id, "DELETE_BOOKINGS")).toBe(false);
  });

  it("deletes a paid booking with its invoice and payment, logged", async () => {
    const admin = await staff("ADMIN", "admin@example.test");
    const customer = await makeCustomer();
    const car = await makeVehicle();
    const period = { start: inDays(3), end: inDays(5) };
    const created = await createBooking(
      customer.id,
      car.id,
      period,
      summaryTotal(car, period),
      { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
      "fr",
      new Date(),
    );
    if (!created.ok) throw new Error(created.error);
    const paid = await recordCounterPayment(
      created.booking.id,
      { method: "CARD", recordedById: admin.id, recordedByName: "Staff" },
      new Date(),
    );
    expect(paid.ok).toBe(true);
    const result = await deleteBookingForGood({ id: admin.id, name: "Staff" }, created.booking.id);
    expect(result).toEqual({ ok: true, reference: created.booking.reference });
    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.invoice.count()).toBe(0);
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "booking.delete" } })).toBe(1);
    // The customer stays.
    expect(await prisma.user.count({ where: { id: customer.id } })).toBe(1);
  });
});
