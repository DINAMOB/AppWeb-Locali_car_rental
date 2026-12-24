import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { IncidentInput } from "@/lib/incident";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { createBooking } from "./bookings";
import { listBookingIncidents, reportIncident, setIncidentStatus } from "./incidents";
import { purgeTestBooking } from "./test-data";

// Rental incidents (D63): declared by staff, followed until closed with their outcome.

let customer: { id: string };
let car: Awaited<ReturnType<typeof makeVehicle>>;
let actor: { id: string; name: string };

const accident = (extra: Partial<IncidentInput> = {}): IncidentInput => ({
  kind: "ACCIDENT",
  occurredAt: new Date(),
  place: "Saint-Denis",
  description: "Rear bumper",
  thirdParty: null,
  policeReport: null,
  towed: false,
  holdVehicle: false,
  ...extra,
});

async function booking(day = 10) {
  const period = { start: inDays(day), end: inDays(day + 2) };
  const result = await createBooking(
    customer.id,
    car.id,
    period,
    summaryTotal(car, period),
    { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
    "fr",
    new Date(),
  );
  if (!result.ok) throw new Error(result.error);
  return result.booking;
}

beforeEach(async () => {
  await resetDatabase();
  customer = await makeCustomer();
  car = await makeVehicle();
  const clerk = await makeCustomer();
  actor = { id: clerk.id, name: "Staff" };
});

afterAll(() => prisma.$disconnect());

describe("incidents", () => {
  it("declares an incident on the booking's car and audits it", async () => {
    const b = await booking();
    const r = await reportIncident(actor, b.id, accident());
    expect(r.ok).toBe(true);
    const [incident] = await listBookingIncidents(b.id);
    expect(incident).toMatchObject({ kind: "ACCIDENT", status: "OPEN", createdByName: "Staff" });
    const stored = await prisma.bookingIncident.findFirstOrThrow({ select: { vehicleId: true } });
    expect(stored.vehicleId).toBe(car.id);
    expect(await prisma.auditLog.count({ where: { action: "incident.report" } })).toBe(1);
    // The car stays in service unless asked.
    const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: car.id } });
    expect(vehicle.inService).toBe(true);
  });

  it("takes the car out of service when asked", async () => {
    const b = await booking();
    await reportIncident(actor, b.id, accident({ holdVehicle: true }));
    const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: car.id } });
    expect([vehicle.inService, vehicle.holdReason]).toEqual([false, "OUT_OF_ORDER"]);
  });

  it("refuses an unknown booking", async () => {
    const r = await reportIncident(actor, crypto.randomUUID(), accident());
    expect(r).toEqual({ ok: false, error: "unknownBooking" });
  });

  it("closes only with an outcome, once, and reopens", async () => {
    const b = await booking();
    const r = await reportIncident(actor, b.id, accident());
    if (!r.ok) throw new Error(r.error);
    const now = new Date();
    expect(await setIncidentStatus(actor, b.id, r.id, "CLOSED", " ", now)).toEqual({
      ok: false,
      error: "noteRequired",
    });
    expect(await setIncidentStatus(actor, b.id, r.id, "CLOSED", "Insurer paid", now)).toEqual({
      ok: true,
    });
    // A second click on the same button.
    expect(await setIncidentStatus(actor, b.id, r.id, "CLOSED", "Again", now)).toEqual({
      ok: false,
      error: "statusChanged",
    });
    const [closed] = await listBookingIncidents(b.id);
    expect(closed).toMatchObject({ status: "CLOSED", closingNote: "Insurer paid" });
    expect(await setIncidentStatus(actor, b.id, r.id, "IN_PROGRESS", null, now)).toEqual({
      ok: true,
    });
    const [reopened] = await listBookingIncidents(b.id);
    expect(reopened).toMatchObject({ status: "IN_PROGRESS", closingNote: null, closedAt: null });
  });

  it("an incident of another booking cannot be moved from this one", async () => {
    const [a, other] = [await booking(), await booking(20)];
    const r = await reportIncident(actor, a.id, accident());
    if (!r.ok) throw new Error(r.error);
    expect(await setIncidentStatus(actor, other.id, r.id, "IN_PROGRESS", null, new Date())).toEqual(
      { ok: false, error: "statusChanged" },
    );
  });

  it("goes with a test booking when it is purged", async () => {
    const b = await booking();
    await reportIncident(actor, b.id, accident());
    await prisma.booking.update({ where: { id: b.id }, data: { isTestData: true } });
    await purgeTestBooking(actor, b.id);
    expect(await prisma.bookingIncident.count()).toBe(0);
  });
});
