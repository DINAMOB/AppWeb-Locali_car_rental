import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { inDays, makeCustomer, makeVehicle, resetDatabase } from "@/test/db";
import { getCustomerBookingFile, recordInspection, reportDamage } from "./fleet-care";
import { reportSignature, signInspection } from "./inspection-signatures";

// The customer's signature on a condition report (D68), against a real database: given with the
// report, given later, asked again when the report is completed, never on someone else's booking.

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const drawing = `M10 200 ${Array.from({ length: 20 }, (_, i) => `L${20 + i * 10} ${190 - i}`).join(" ")}`;
const context = { ipAddress: "192.0.2.1", userAgent: "test" };
const readings = {
  mileageKm: 10_000,
  fuelEighths: 8,
  licenseChecked: true,
  pickupMileageWrong: false,
  repriceEarly: false,
  afterReturn: null,
};
const dent = {
  part: null,
  markX: null,
  markY: null,
  location: "Left door",
  description: "10 cm scratch",
  severity: "MINOR" as const,
};

/** A rental ready for its keys, its customer and the staff member at the counter. */
async function setUp(over: { startAt?: Date; createdAt?: Date } = {}) {
  const staff = await prisma.user.create({
    data: { name: "Counter", email: "counter@example.test", role: "ADMIN" },
    select: { id: true, name: true },
  });
  const customer = await makeCustomer();
  await prisma.user.update({
    where: { id: customer.id },
    data: { name: "Marie Dupont", licenseVerifiedAt: new Date() },
  });
  const car = await makeVehicle();
  const booking = await prisma.booking.create({
    data: {
      reference: "LOC-SIGN01",
      vehicleId: car.id,
      userId: customer.id,
      startAt: new Date(),
      endAt: inDays(2),
      status: "CONFIRMED",
      totalCents: 8000,
      dailyRateCents: 4000,
      depositCents: 80000,
      depositStatus: "ON_SITE",
      ...over,
    },
    select: { id: true },
  });
  await prisma.invoice.create({
    data: {
      number: "F-SIGN-1",
      bookingId: booking.id,
      issuedAt: new Date(),
      totalCents: 8000,
      netCents: 7373,
      vatCents: 627,
      vatRateBp: 850,
      content: {},
    },
  });
  const report = async (kind: "PICKUP" | "RETURN" = "PICKUP") => {
    const file = (await getCustomerBookingFile(customer.id, booking.id))!;
    const inspection = file.inspections.find((i) => i.kind === kind)!;
    return { id: inspection.id, state: reportSignature(inspection, file) };
  };
  return { staff, customer, car, booking, report };
}

describe("signature of a condition report", () => {
  it("is saved with the report signed on the device, damage included", async () => {
    const { staff, customer, booking, report } = await setUp();
    expect(
      await recordInspection(staff, booking.id, "PICKUP", readings, [], {
        damages: [dent],
        signature: { drawing, context },
      }),
    ).toMatchObject({ ok: true });

    const { state } = await report();
    expect(state.canSign).toBe(false);
    expect(state.current).toMatchObject({
      signerName: "Marie Dupont",
      witnessName: "Counter",
      drawing,
    });
    expect(await prisma.inspectionSignature.findMany()).toMatchObject([
      { signerId: customer.id, ipAddress: "192.0.2.1" },
    ]);
    expect(await prisma.auditLog.count({ where: { action: "inspection.signOnSite" } })).toBe(1);
  });

  it("is not kept when the report is refused", async () => {
    const { staff, booking } = await setUp();
    expect(
      await recordInspection(staff, booking.id, "PICKUP", readings, [], {
        damages: [{ ...dent, severity: "MAJOR" }],
        signature: { drawing, context },
      }),
    ).toEqual({ ok: false, error: "vehicleDamaged" });
    expect(await prisma.inspectionSignature.count()).toBe(0);
  });

  it("can be given later from the account, once, by the customer of the booking only", async () => {
    const { staff, customer, booking, report } = await setUp();
    await recordInspection(staff, booking.id, "PICKUP", readings, []);
    const { id, state } = await report();
    expect(state).toMatchObject({ current: null, canSign: true });

    const stranger = await makeCustomer();
    const sign = (ownerId: string, digest = state.digest) =>
      signInspection(booking.id, id, { drawing, context, ownerId }, digest, new Date());
    expect(await sign(stranger.id)).toBe("unavailable");
    expect(await sign(customer.id, "stale")).toBe("changed");
    expect(await prisma.inspectionSignature.count()).toBe(0);
    const twice = await Promise.all([sign(customer.id), sign(customer.id)]);
    expect(twice.sort()).toEqual(["already", "signed"]);
    expect(await prisma.inspectionSignature.findMany()).toMatchObject([
      { signerName: "Marie Dupont", witnessName: null },
    ]);
  });

  it("is asked again when damage is added to a signed report", async () => {
    const { staff, customer, car, booking, report } = await setUp();
    await recordInspection(staff, booking.id, "PICKUP", readings, []);
    await recordInspection(staff, booking.id, "RETURN", readings, [], {
      signature: { drawing, context },
    });
    // The car is back: its state at the pick-up is no longer to be signed.
    expect((await report("PICKUP")).state.canSign).toBe(false);
    const signed = await report("RETURN");
    expect(signed.state.current).not.toBeNull();

    expect(await reportDamage(staff, car.id, dent, [], signed.id)).toEqual({ ok: true });
    const { state } = await report("RETURN");
    expect(state).toMatchObject({ current: null, canSign: true });
    expect(state.outdatedSince).toBeInstanceOf(Date);
    const again = { drawing, context, ownerId: customer.id };
    expect(await signInspection(booking.id, signed.id, again, state.digest, new Date())).toBe(
      "signed",
    );
    // Both stay: what was accepted before the damage was added, and after.
    expect(await prisma.inspectionSignature.count()).toBe(2);
  });

  it("is not asked for a report copied from paper, but is for the return made here", async () => {
    const { staff, customer, booking, report } = await setUp({ startAt: inDays(-3) });
    await prisma.inspection.create({
      data: { bookingId: booking.id, kind: "PICKUP", createdAt: inDays(-3) },
    });
    const { id, state } = await report();
    expect(state.canSign).toBe(false);
    const signing = { drawing, context, ownerId: customer.id };
    expect(await signInspection(booking.id, id, signing, state.digest, new Date())).toBe(
      "unavailable",
    );
    await recordInspection(staff, booking.id, "RETURN", readings, []);
    expect((await report("RETURN")).state.canSign).toBe(true);
  });

  it("goes with the report", async () => {
    const { staff, booking } = await setUp();
    await recordInspection(staff, booking.id, "PICKUP", readings, [], {
      signature: { drawing, context },
    });
    await prisma.inspection.deleteMany();
    expect(await prisma.inspectionSignature.count()).toBe(0);
  });
});
