// Orders, handovers and extensions used out of order or at the same moment: what the booking must
// refuse. Races repeat a few times with a growing delay, so that each order of arrival is met.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestExtensionAction } from "@/app/[locale]/account/bookings/[id]/actions";
import {
  createBookingAction,
  createGuestBookingAction,
} from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import { rescheduleBookingAction } from "@/app/[locale]/admin/bookings/[id]/actions";
import { licenseVerifiedFor } from "@/lib/fleet-care";
import { prisma } from "@/lib/prisma";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import {
  byCard,
  datesForm,
  extensionForm,
  guestOrder,
  makeStaff,
  makeVerifiedCustomer,
  orderForm,
  report,
  terms,
  together,
  type Car,
  type Staff,
} from "@/test/rental";
import { createAppointment } from "./appointments";
import { changeBookingVehicle, correctBookingDriver, rescheduleBooking } from "./booking-changes";
import { confirmBookingByLink } from "./booking-confirmation";
import {
  approveNightBooking,
  cancelBooking,
  createBooking,
  expireStaleBookings,
  getDriverProfile,
  guestBookingExpiry,
  recordCounterPayment,
} from "./bookings";
import { decideExtension, requestExtension } from "./extensions";
import { getContract, signContract } from "./contracts";
import { getBookingInspections, recordInspection } from "./fleet-care";
import { createGuestBooking } from "./guest-booking";
import { reportIncident } from "./incidents";
import { isVehicleFree, setVehicleHold } from "./vehicles";

const who = vi.hoisted(() => ({ user: {} as object, staff: {} as object }));
vi.mock("@/server/auth", () => ({
  requireUser: async () => ({ user: who.user }),
  requireAdmin: async () => ({ user: who.staff }),
  getSession: async () => null,
}));
vi.mock("@/server/email", () => import("@/test/fake-email"));
vi.mock("./staff-alerts", () => ({ alertStaff: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));
vi.mock("@/i18n/navigation", () => ({ redirect: () => ({}) }));

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const RUNS = 12;
let staff: Staff;

const load = (id: string) =>
  prisma.booking.findUniqueOrThrow({
    where: { id },
    include: { inspections: true, extensions: true, invoices: true },
  });
async function book(userId: string, car: Car, start: Date, end: Date, more: object = {}) {
  const total = summaryTotal(car, { start, end });
  const order = { ...terms(), ...more };
  const result = await createBooking(
    userId,
    car.id,
    { start, end },
    total,
    order,
    "fr",
    new Date(),
  );
  if (!result.ok) throw new Error(result.error);
  return result.booking.id;
}
const pay = (id: string) => recordCounterPayment(id, byCard(staff), new Date());
const handOver = (id: string) => recordInspection(staff, id, "PICKUP", report(), []);
const at = (now: Date) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
};

/** The customer asks online for a later return. */
async function ask(userId: string, id: string, end: Date) {
  who.user = { id: userId, email: "a@example.test", name: "A", locale: "fr" };
  const answer = await requestExtensionAction(id, {}, extensionForm(end));
  const booking = await load(id);
  return { answer, status: booking.extensions[0]?.status, moved: +booking.endAt! === +end };
}

beforeEach(async () => {
  await resetDatabase();
  staff = await makeStaff();
  who.staff = staff;
});
afterEach(() => vi.useRealTimers());
afterAll(() => prisma.$disconnect());

describe("online quota", () => {
  it("counts a car never collected until its return date", async () => {
    const customer = await makeCustomer();
    who.user = { ...customer, emailVerified: true };
    const order = async (now: Date) => {
      vi.setSystemTime(now);
      const car = await makeVehicle();
      const start = new Date(+now + 2 * HOUR);
      const data = orderForm(car, start, new Date(+start + 30 * DAY));
      return ((await createBookingAction(car.id, "fr", {}, data)) as { error?: string })?.error;
    };
    const first = inDays(1, 1);
    at(first);
    for (let i = 0; i < 3; i++) expect(await order(first)).toBeUndefined();
    const later = new Date(+first + 3 * HOUR); // the three departures are over: nobody came
    expect(await order(later)).toBe("tooManyUpcoming");

    // A cancelled one gives its place back.
    const { id } = await prisma.booking.findFirstOrThrow();
    await cancelBooking(id, { reason: "noShow", note: null }, later, "Staff");
    expect(await order(later)).toBeUndefined();
  });

  it("is one per mailbox, whatever follows the +", async () => {
    const period = { start: inDays(10), end: inDays(12) };
    const order = async (email: string) => {
      const result = await createGuestBooking(
        guestOrder(await makeVehicle(), email, period),
        "fr",
        new Date(),
      );
      return result.ok ? confirmBookingByLink(result.booking.id, new Date()) : result.error;
    };
    const answers = [];
    for (let i = 0; i < 5; i++) answers.push(await order(`marie+${i}@example.test`));
    expect(answers.filter((answer) => answer === "confirmed")).toHaveLength(3);
    // "_" is a wildcard in SQL: this one is somebody else.
    expect(await order("mari_@example.test")).toBe("confirmed");
  });
});

describe("night request (D62)", () => {
  it("moved to the day by staff: confirmed, never released on its own", async () => {
    const customer = await makeCustomer();
    const car = await makeVehicle();
    const id = await book(customer.id, car, inDays(10, 10), inDays(12));
    expect(await load(id)).toMatchObject({ status: "PENDING", needsApproval: true });
    const move = datesForm(inDays(10), inDays(12));
    expect(await rescheduleBookingAction(id, "fr", {}, move)).toEqual({ done: true });
    await expireStaleBookings(new Date(Date.now() + 2 * HOUR));
    expect(await load(id)).toMatchObject({ status: "CONFIRMED", needsApproval: false });
    expect(await isVehicleFree(car.id, { start: inDays(10), end: inDays(12) })).toBe(false);
  });

  it("without an account, still waits for its link", async () => {
    const customer = await makeCustomer();
    const now = new Date();
    const id = await book(customer.id, await makeVehicle(), inDays(10, 10), inDays(12), {
      expiresAt: guestBookingExpiry(now, inDays(10)),
      driver: await getDriverProfile(customer.id),
    });
    await rescheduleBookingAction(id, "fr", {}, datesForm(inDays(10), inDays(12)));
    expect((await load(id)).status).toBe("PENDING");
    expect(await confirmBookingByLink(id, new Date())).toBe("confirmed");
  });

  it("approved at the last moment: the release does not cancel it", async () => {
    for (let i = 0; i < RUNS; i++) {
      const customer = await makeCustomer();
      const id = await book(customer.id, await makeVehicle(), inDays(10, 10), inDays(12));
      const due = (await load(id)).approvalDueAt!;
      const [, approved] = await together(
        () => expireStaleBookings(due),
        () => approveNightBooking(id, new Date(+due - 1)),
        i % 5,
      );
      expect((await load(id)).status).toBe(approved.ok ? "CONFIRMED" : "CANCELLED");
    }
  });
});

describe("handover", () => {
  it("never leaves a car out on a cancelled booking", async () => {
    for (let i = 0; i < RUNS; i++) {
      const customer = await makeVerifiedCustomer();
      const id = await book(customer.id, await makeVehicle(), inDays(1), inDays(3));
      await pay(id);
      const [out, cancelled] = await together(
        () => handOver(id),
        () => cancelBooking(id, { reason: "noShow", note: null }, new Date(), "Staff"),
        i,
      );
      expect([out.ok, cancelled.ok].filter(Boolean)).toHaveLength(1);
      expect((await load(id)).inspections).toHaveLength(out.ok ? 1 : 0);
    }
  });

  it("days ahead is refused while the car is promised to someone before", async () => {
    const [before, after] = [await makeVerifiedCustomer(), await makeVerifiedCustomer()];
    const car = await makeVehicle();
    const first = await book(before.id, car, inDays(1), inDays(3));
    const later = await book(after.id, car, inDays(10), inDays(12));
    await pay(first);
    await pay(later);
    expect(await handOver(later)).toEqual({ ok: false, error: "vehiclePromised" });
    expect(await handOver(first)).toMatchObject({ ok: true });
  });

  it("does not deadlock with an extension or new dates of the same booking", async () => {
    for (let i = 0; i < 2 * RUNS; i++) {
      const customer = await makeVerifiedCustomer();
      const id = await book(customer.id, await makeVehicle(), inDays(1), inDays(3));
      await pay(id);
      await together(
        () => handOver(id),
        (): Promise<unknown> =>
          i % 2
            ? requestExtension(customer.id, id, inDays(5), new Date())
            : rescheduleBooking(id, { start: inDays(1), end: inDays(4) }, staff, new Date()),
        i >> 1,
      );
    }
  });
});

it("a guest form sent twice at once makes one booking and keeps the account", async () => {
  for (let i = 0; i < 3; i++) {
    // Three times: six attempts an hour per connection.
    const car = await makeVehicle();
    const email = `new${i}@example.test`;
    const send = () =>
      createGuestBookingAction(
        car.id,
        "fr",
        {},
        orderForm(car, inDays(10), inDays(12), {
          email,
          firstName: "Marie",
          lastName: "Visiteur",
          elapsedMs: "9000",
          phone: "+262692112233",
          birthDate: "1980-01-01",
          addressLine: "2 rue",
          postalCode: "97410",
          city: "Saint-Pierre",
          licenseIssuedOn: "2000-01-01",
        }),
      );
    await together(send, send, 0);
    expect(await prisma.booking.count({ where: { user: { email } } })).toBe(1);
  }
});

describe("extension accepted on its own", () => {
  it("not beyond the end of the licence", async () => {
    const customer = await makeCustomer();
    await prisma.user.update({
      where: { id: customer.id },
      data: { licenseExpiresOn: new Date(inDays(14).toISOString().slice(0, 10)) },
    });
    const id = await book(customer.id, await makeVehicle(), inDays(10), inDays(12));
    expect(await ask(customer.id, id, inDays(20))).toMatchObject({
      status: "REQUESTED",
      moved: false,
    });
    // Within it: accepted at once.
    const other = await book(customer.id, await makeVehicle(), inDays(10), inDays(12));
    expect(await ask(customer.id, other, inDays(13))).toMatchObject({ moved: true });
  });

  it("not beyond the technical inspection of a car already out", async () => {
    const customer = await makeVerifiedCustomer();
    const car = await makeVehicle();
    await prisma.vehicle.update({
      where: { id: car.id },
      data: { technicalInspectionDueOn: new Date(inDays(5).toISOString().slice(0, 10)) },
    });
    const id = await book(customer.id, car, inDays(1), inDays(3));
    await pay(id);
    expect(await handOver(id)).toMatchObject({ ok: true });
    expect(await ask(customer.id, id, inDays(20))).toMatchObject({
      status: "REQUESTED",
      moved: false,
    });
  });

  it.each([
    [
      "stolen",
      (id: string) =>
        reportIncident(staff, id, {
          kind: "THEFT",
          occurredAt: new Date(),
          place: null,
          description: "Stolen",
          thirdParty: null,
          policeReport: "PV 1",
          towed: false,
          holdVehicle: true,
        }),
    ],
    ["called to the garage", (_: string, carId: string) => setVehicleHold(carId, "GARAGE")],
  ])("not when the car is %s", async (_, act) => {
    const customer = await makeVerifiedCustomer();
    const car = await makeVehicle();
    const start = inDays(1);
    const id = await book(customer.id, car, start, inDays(3));
    at(start);
    await pay(id);
    expect(await handOver(id)).toMatchObject({ ok: true });
    at(new Date(+start + 2 * HOUR));
    await act(id, car.id);
    expect(await ask(customer.id, id, inDays(10))).toMatchObject({
      status: "REQUESTED",
      moved: false,
    });
  });
});

describe("extension and the rest of the booking", () => {
  it("follows the car when staff changes it at the same moment", async () => {
    for (let i = 0; i < RUNS; i++) {
      const customer = await makeCustomer();
      const [car, other] = [await makeVehicle(), await makeVehicle()];
      const id = await book(customer.id, car, inDays(10), inDays(12));
      const garage = { startAt: inDays(13), endAt: inDays(15) };
      await createAppointment(
        staff.id,
        other.id,
        { kind: "REPAIR", ...garage, notes: null },
        new Date(),
      );
      await together(
        () => requestExtension(customer.id, id, inDays(16), new Date()),
        () => changeBookingVehicle(id, other.id, false, staff, new Date()),
        i % 8,
      );
      const { vehicleId, endAt } = await load(id);
      expect(vehicleId === other.id && endAt! > garage.startAt).toBe(false);
    }
  });

  it("is billed once when asked during the counter payment", async () => {
    for (let i = 0; i < RUNS; i++) {
      const customer = await makeCustomer();
      const id = await book(customer.id, await makeVehicle(), inDays(10), inDays(12));
      await together(
        () => pay(id),
        () => requestExtension(customer.id, id, inDays(16), new Date()),
        i,
      );
      const { invoices, extensions, totalCents } = await load(id);
      const apart = extensions
        .filter((extension) => extension.billedSeparately)
        .reduce((sum, extension) => sum + extension.extraCents, 0);
      expect(invoices[0].totalCents + apart).toBe(totalCents);
    }
  });

  it("once refused, leaves dates and car free to change", async () => {
    const customer = await makeVerifiedCustomer();
    const [car, other] = [await makeVehicle(), await makeVehicle()];
    const id = await book(customer.id, car, inDays(5), inDays(8));
    expect((await ask(customer.id, id, inDays(80))).status).toBe("REQUESTED");
    const [{ id: request }] = (await load(id)).extensions;
    expect(await decideExtension(request, false, "Staff", new Date())).toMatchObject({ ok: true });
    const period = { start: inDays(6), end: inDays(9) };
    expect(await rescheduleBooking(id, period, staff, new Date())).toMatchObject({ ok: true });
    expect(await changeBookingVehicle(id, other.id, false, staff, new Date())).toMatchObject({
      ok: true,
    });
  });
});

describe("driver of the contract corrected (D72)", () => {
  /** Booked with a birth date typed wrong, corrected on the customer's file since, then verified. */
  async function mistyped() {
    const customer = await makeCustomer();
    const car = await makeVehicle();
    await prisma.vehicle.update({
      where: { id: car.id },
      data: { youngDriverDepositCents: 200_000 },
    });
    const right = new Date("1984-04-15T00:00:00Z");
    const set = (birthDate: Date) =>
      prisma.user.update({ where: { id: customer.id }, data: { birthDate } });
    // Young by the birth date alone: 21 at most on the day, even booked on 31 December for 1 January.
    const young = new Date();
    young.setUTCFullYear(young.getUTCFullYear() - 20, 0, 1);
    young.setUTCHours(0, 0, 0, 0);
    await set(young);
    const id = await book(customer.id, car, inDays(1), inDays(3), { createdByStaffName: "Staff" });
    await set(right);
    const user = await prisma.user.update({
      where: { id: customer.id },
      data: { licenseVerifiedAt: new Date() },
    });
    return { id, car, user, right };
  }
  const verified = async (id: string) => licenseVerifiedFor((await getBookingInspections(id))!);

  it("opens the licence step, with the deposit, an amendment and signatures to renew", async () => {
    const { id, car, user, right } = await mistyped();
    const before = await load(id);
    expect(before).toMatchObject({ youngDriver: true, depositCents: 200_000 });
    expect(await verified(id)).toBe(false);
    const contract = (await getContract(id))!;
    const signer = { role: "CUSTOMER" as const, signerId: user.id, signerName: user.name };
    const context = { ipAddress: null, userAgent: null };
    const drawing = "M0 0L1 1";
    await signContract(id, { ...signer, drawing }, contract.digest!, context, new Date());
    expect((await getContract(id))!.signatures.customer).toBeTruthy();

    expect(await correctBookingDriver(id, user.updatedAt, staff)).toEqual({ ok: true });
    const { depositCents } = await prisma.vehicle.findUniqueOrThrow({ where: { id: car.id } });
    expect(await load(id)).toMatchObject({
      driverBirthDate: right,
      youngDriver: false,
      depositCents,
      totalCents: before.totalCents,
    });
    expect(await verified(id)).toBe(true);
    const after = (await getContract(id))!;
    expect(after.signatures.customer).toBeFalsy();
    expect(after.contract!.amendments.at(-1)!.content?.driver).toMatchObject({
      birthDate: "1984-04-15",
      previous: { birthDate: before.driverBirthDate!.toISOString().slice(0, 10) },
    });
    // Nothing left to correct: a second click adds no amendment.
    expect(await correctBookingDriver(id, user.updatedAt, staff)).toMatchObject({ ok: false });
  });

  it("is refused on details staff has not seen, on an expired licence and once the car is gone", async () => {
    const { id, user } = await mistyped();
    expect(await correctBookingDriver(id, new Date(0), staff)).toEqual({
      ok: false,
      error: "statusChanged",
    });
    const expired = await prisma.user.update({
      where: { id: user.id },
      data: { licenseExpiresOn: new Date("2020-01-01T00:00:00Z") },
    });
    expect(await correctBookingDriver(id, expired.updatedAt, staff)).toEqual({
      ok: false,
      error: "driverLicenseExpired",
    });
    await prisma.inspection.create({
      data: { bookingId: id, kind: "PICKUP", licenseChecked: true },
    });
    expect(await correctBookingDriver(id, expired.updatedAt, staff)).toEqual({
      ok: false,
      error: "alreadyPickedUp",
    });
    expect((await load(id)).youngDriver).toBe(true);
  });
});
