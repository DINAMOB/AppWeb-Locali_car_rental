import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import type { InspectionInput } from "@/lib/fleet-care";
import { inDays, makeCustomer, makeVehicle, resetDatabase } from "@/test/db";
import { listReturnsWithoutMileage } from "./agenda";
import { logRepair, recordInspection, recordReturnMileage, reportDamage } from "./fleet-care";
import { saveDriverDetails } from "./users";
import { listBookableVehicles, listPaperVehicles, setVehicleHold } from "./vehicles";

// Key handover and return against a real database: what keeps the car in (open major damage,
// previous rental still out), the state set during a rental, the audit lines (flotte-01 to 03,
// backoffice-4).

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

let serial = 0;

async function makeStaff() {
  serial++;
  return prisma.user.create({
    data: { name: `Staff ${serial}`, email: `staff${serial}@example.test`, role: "ADMIN" },
    select: { id: true, name: true },
  });
}

/** A confirmed booking ready for its keys: licence verified, deposit on site, invoice issued. */
async function makeReadyBooking(vehicleId: string, start: Date, end: Date) {
  serial++;
  const customer = await makeCustomer();
  await prisma.user.update({
    where: { id: customer.id },
    data: { licenseVerifiedAt: new Date() },
  });
  const booking = await prisma.booking.create({
    data: {
      reference: `LOC-T${String(serial).padStart(5, "0")}`,
      vehicleId,
      userId: customer.id,
      startAt: start,
      endAt: end,
      status: "CONFIRMED",
      totalCents: 8000,
      dailyRateCents: 4000,
      depositCents: 80000,
      depositStatus: "ON_SITE",
    },
    select: { id: true },
  });
  await prisma.invoice.create({
    data: {
      number: `F-TEST-${serial}`,
      bookingId: booking.id,
      issuedAt: new Date(),
      totalCents: 8000,
      netCents: 7373,
      vatCents: 627,
      vatRateBp: 850,
      content: {},
    },
  });
  return booking;
}

const report = (over: Partial<InspectionInput> = {}): InspectionInput => ({
  mileageKm: 10_000,
  fuelEighths: 8,
  licenseChecked: true,
  pickupMileageWrong: false,
  repriceEarly: false,
  afterReturn: null,
  ...over,
});

describe("key handover", () => {
  it("waits for the repair of an open major damage", async () => {
    const staff = await makeStaff();
    const car = await makeVehicle();
    const booking = await makeReadyBooking(car.id, inDays(0), inDays(2));
    const damage = {
      part: null,
      markX: null,
      markY: null,
      location: "Front",
      description: "Broken axle",
      severity: "MAJOR" as const,
    };
    expect(await reportDamage(staff, car.id, damage, [])).toEqual({ ok: true });

    expect(await recordInspection(staff, booking.id, "PICKUP", report(), [])).toEqual({
      ok: false,
      error: "vehicleDamaged",
    });

    const [open] = await prisma.damage.findMany({ where: { vehicleId: car.id } });
    const repair = { performedAt: new Date(), description: "Axle replaced", damageIds: [open.id] };
    expect(await logRepair(staff, car.id, repair, [])).toEqual({ ok: true });
    expect(await recordInspection(staff, booking.id, "PICKUP", report(), [])).toMatchObject({
      ok: true,
    });

    const actions = await prisma.auditLog.findMany({
      where: { actorId: staff.id },
      select: { action: true },
      orderBy: { createdAt: "asc" },
    });
    expect(actions.map((a) => a.action)).toEqual([
      "damage.report",
      "repair.log",
      "inspection.pickup",
    ]);
  });

  it("waits for the return of the previous rental of the car", async () => {
    const staff = await makeStaff();
    const car = await makeVehicle();
    const previous = await makeReadyBooking(car.id, inDays(-3), inDays(-1));
    const next = await makeReadyBooking(car.id, inDays(0), inDays(2));
    expect(await recordInspection(staff, previous.id, "PICKUP", report(), [])).toMatchObject({
      ok: true,
    });

    expect(await recordInspection(staff, next.id, "PICKUP", report(), [])).toEqual({
      ok: false,
      error: "vehicleStillOut",
    });

    expect(
      await recordInspection(staff, previous.id, "RETURN", report({ mileageKm: 10_300 }), []),
    ).toMatchObject({ ok: true });
    expect(
      await recordInspection(staff, next.id, "PICKUP", report({ mileageKm: 10_300 }), []),
    ).toMatchObject({ ok: true });
  });
});

describe("damage found during a report", () => {
  const scratch = {
    part: "REAR_BUMPER",
    markX: 160,
    markY: 410,
    location: "",
    description: "Rayure",
  } as const;

  it("is saved with the report, tied to it", async () => {
    const staff = await makeStaff();
    const car = await makeVehicle();
    const booking = await makeReadyBooking(car.id, inDays(-1), inDays(1));
    const result = await recordInspection(staff, booking.id, "PICKUP", report(), [], {
      damages: [{ ...scratch, severity: "MINOR" }],
    });
    expect(result).toMatchObject({ ok: true });
    const damages = await prisma.damage.findMany({
      where: { vehicleId: car.id },
      select: { part: true, markX: true, severity: true, inspection: { select: { kind: true } } },
    });
    expect(damages).toEqual([
      { part: "REAR_BUMPER", markX: 160, severity: "MINOR", inspection: { kind: "PICKUP" } },
    ]);
  });

  it("keeps a badly damaged car in: no handover, the damage stays on the car", async () => {
    const staff = await makeStaff();
    const car = await makeVehicle();
    const booking = await makeReadyBooking(car.id, inDays(-1), inDays(1));
    expect(
      await recordInspection(staff, booking.id, "PICKUP", report(), [], {
        damages: [{ ...scratch, severity: "MAJOR" }],
      }),
    ).toEqual({ ok: false, error: "vehicleDamaged" });
    expect(await prisma.inspection.count({ where: { bookingId: booking.id } })).toBe(0);
    expect(
      await prisma.damage.findMany({
        where: { vehicleId: car.id },
        select: { severity: true, inspectionId: true },
      }),
    ).toEqual([{ severity: "MAJOR", inspectionId: null }]);
    // Sent again: refused by the open damage, not noted twice.
    expect(
      await recordInspection(staff, booking.id, "PICKUP", report(), [], {
        damages: [{ ...scratch, severity: "MAJOR" }],
      }),
    ).toEqual({ ok: false, error: "vehicleDamaged" });
    expect(await prisma.damage.count({ where: { vehicleId: car.id } })).toBe(1);
  });
});

describe("return", () => {
  it("keeps the state set during the rental, and its date", async () => {
    const staff = await makeStaff();
    const car = await makeVehicle();
    const booking = await makeReadyBooking(car.id, inDays(-2), inDays(0, 1));
    await recordInspection(staff, booking.id, "PICKUP", report(), []);
    // Breakdown during the rental: out of order from the vehicle page.
    expect(await setVehicleHold(car.id, "OUT_OF_ORDER")).toBe(true);
    const before = await prisma.vehicle.findUniqueOrThrow({
      where: { id: car.id },
      select: { outOfServiceSince: true },
    });

    // The return form starts on that state: saved as it is.
    const result = await recordInspection(
      staff,
      booking.id,
      "RETURN",
      report({ mileageKm: 10_200, afterReturn: "OUT_OF_ORDER" }),
      [],
    );
    expect(result).toMatchObject({ ok: true });
    const after = await prisma.vehicle.findUniqueOrThrow({
      where: { id: car.id },
      select: { inService: true, holdReason: true, outOfServiceSince: true },
    });
    expect(after).toEqual({
      inService: false,
      holdReason: "OUT_OF_ORDER",
      outOfServiceSince: before.outOfServiceSince,
    });
    const actions = await prisma.auditLog.findMany({
      where: { actorId: staff.id },
      select: { action: true },
    });
    expect(actions.map((a) => a.action).sort()).toEqual(["inspection.pickup", "inspection.return"]);
  });

  it("puts the car back in service when staff picks available", async () => {
    const staff = await makeStaff();
    const car = await makeVehicle();
    const booking = await makeReadyBooking(car.id, inDays(-2), inDays(0, 1));
    await recordInspection(staff, booking.id, "PICKUP", report(), []);
    await setVehicleHold(car.id, "GARAGE");

    await recordInspection(staff, booking.id, "RETURN", report({ mileageKm: 10_200 }), []);
    const after = await prisma.vehicle.findUniqueOrThrow({
      where: { id: car.id },
      select: { inService: true, holdReason: true, outOfServiceSince: true },
    });
    expect(after).toEqual({ inService: true, holdReason: null, outOfServiceSince: null });
    expect(
      await prisma.auditLog.count({ where: { actorId: staff.id, action: "vehicle.release" } }),
    ).toBe(1);
  });
});

describe("return without a mileage (D70)", () => {
  it("closes the rental, the reading left empty", async () => {
    const staff = await makeStaff();
    const car = await makeVehicle();
    const booking = await makeReadyBooking(car.id, inDays(-2), inDays(0, 1));
    await recordInspection(staff, booking.id, "PICKUP", report(), []);
    const back = await recordInspection(
      staff,
      booking.id,
      "RETURN",
      report({ mileageKm: null, pickupMileageWrong: true }),
      [],
    );
    expect(back.ok).toBe(true);
    const saved = await prisma.booking.findUniqueOrThrow({
      where: { id: booking.id },
      select: {
        status: true,
        inspections: { select: { kind: true, mileageKm: true, mileageWrong: true } },
      },
    });
    expect(saved.status).toBe("COMPLETED");
    expect(saved.inspections).toContainEqual({
      kind: "RETURN",
      mileageKm: null,
      mileageWrong: false,
    });
    expect(saved.inspections).toContainEqual({
      kind: "PICKUP",
      mileageKm: 10_000,
      mileageWrong: false,
    });
  });
});

describe("cars offered by the agency form (D70)", () => {
  const ids = async (list: Promise<{ id: string }[]>) => (await list).map((v) => v.id);

  it("leave out a car late on its return, whatever the kind of booking", async () => {
    const staff = await makeStaff();
    const [late, free] = [await makeVehicle(), await makeVehicle()];
    const booking = await makeReadyBooking(late.id, inDays(-3), inDays(-1));
    await recordInspection(staff, booking.id, "PICKUP", report(), []);
    expect(await ids(listPaperVehicles())).toEqual([free.id]);
    expect(await ids(listBookableVehicles(null))).toEqual([free.id]);
    expect(await ids(listBookableVehicles({ start: inDays(5), end: inDays(6) }))).toEqual([
      free.id,
    ]);
    await recordInspection(staff, booking.id, "RETURN", report(), []);
    expect(await ids(listPaperVehicles())).toHaveLength(2);
  });

  it("leave out a car on hire now without its handover recorded, not one booked for later", async () => {
    const [onHire, later] = [await makeVehicle(), await makeVehicle()];
    await makeReadyBooking(onHire.id, inDays(-1), inDays(1));
    await makeReadyBooking(later.id, inDays(3), inDays(4));
    expect(await ids(listBookableVehicles(null))).toEqual([later.id]);
    expect(await ids(listBookableVehicles({ start: inDays(5), end: inDays(6) }))).toHaveLength(2);
  });
});

describe("driver details saved in two steps (D70)", () => {
  it("keep the licence check when only the address changes, not when the licence does", async () => {
    const customer = await makeCustomer();
    await prisma.user.update({
      where: { id: customer.id },
      data: { licenseNumber: "AB123456", licenseVerifiedAt: new Date() },
    });
    const read = () =>
      prisma.user.findUniqueOrThrow({
        where: { id: customer.id },
        select: { licenseNumber: true, licenseVerifiedAt: true, city: true },
      });
    await saveDriverDetails(customer.id, { city: "Saint-Pierre" });
    expect(await read()).toMatchObject({ licenseNumber: "AB123456", city: "Saint-Pierre" });
    expect((await read()).licenseVerifiedAt).not.toBeNull();
    await saveDriverDetails(customer.id, { licenseNumber: "CD123456" });
    expect((await read()).licenseVerifiedAt).toBeNull();
  });
});

describe("return without the odometer", () => {
  // Not inDays(0): past 06:10 UTC, a booking created now for 06:00 reads as a paper rental (D28).
  const justNow = () => new Date(Date.now() - 60_000);

  it("is reminded until the reading is typed, once", async () => {
    const staff = await makeStaff();
    const car = await makeVehicle();
    const booking = await makeReadyBooking(car.id, justNow(), inDays(2));
    await recordInspection(staff, booking.id, "PICKUP", report({ mileageKm: 10_000 }), []);
    expect(await recordReturnMileage(staff, booking.id, 10_100, false)).toEqual({
      ok: false,
      error: "notInspectable",
    });
    await recordInspection(staff, booking.id, "RETURN", report({ mileageKm: null }), []);
    expect((await listReturnsWithoutMileage(new Date())).map((r) => r.id)).toEqual([booking.id]);

    expect(await recordReturnMileage(staff, booking.id, 9_000, false)).toEqual({
      ok: false,
      error: "mileageBelowPickup",
    });
    expect(await recordReturnMileage(staff, booking.id, 10_100, false)).toEqual({ ok: true });
    expect(await recordReturnMileage(staff, booking.id, 10_200, false)).toEqual({
      ok: false,
      error: "alreadyDone",
    });
    expect(await listReturnsWithoutMileage(new Date())).toEqual([]);
    expect(await prisma.auditLog.count({ where: { action: "inspection.mileage" } })).toBe(1);
  });

  it("is no longer reminded once the car left again", async () => {
    const staff = await makeStaff();
    const car = await makeVehicle();
    const first = await makeReadyBooking(car.id, justNow(), inDays(2));
    await recordInspection(staff, first.id, "PICKUP", report(), []);
    await recordInspection(staff, first.id, "RETURN", report({ mileageKm: null }), []);
    expect((await listReturnsWithoutMileage(new Date())).map((r) => r.id)).toEqual([first.id]);
    const second = await makeReadyBooking(car.id, inDays(3), inDays(4));
    expect(await recordInspection(staff, second.id, "PICKUP", report(), [])).toMatchObject({
      ok: true,
    });
    expect(await listReturnsWithoutMileage(new Date())).toEqual([]);
  });
});
