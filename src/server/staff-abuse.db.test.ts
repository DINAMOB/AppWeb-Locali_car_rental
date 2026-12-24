// What staff certify, delete or share, and what a customer can still do to a booking file.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rateBookingAction } from "@/app/[locale]/account/bookings/actions";
import { deleteAccountAction } from "@/app/[locale]/account/profile/actions";
import { saveClientDriverAction } from "@/app/[locale]/admin/bookings/new/actions";
import {
  deleteBookingAction,
  verifyBookingLicenseAction,
} from "@/app/[locale]/admin/bookings/[id]/actions";
import { prisma } from "@/lib/prisma";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import {
  byCard,
  driverDetails,
  form,
  guestOrder,
  makeStaff,
  makeVerifiedCustomer,
  report,
  terms,
  type Car,
  type Staff,
} from "@/test/rental";
import { findClientByEmail, getClient, paperRentalsClient } from "./agency-clients";
import { confirmBookingByLink } from "./booking-confirmation";
import { createBooking, recordCounterPayment } from "./bookings";
import {
  grantCalendarRequest,
  listCalendarRequests,
  requestCalendarAccess,
  withdrawFormerMemberCalendar,
} from "./calendar-access";
import { recordInspection } from "./fleet-care";
import { createGuestBooking } from "./guest-booking";
import { reportIncident } from "./incidents";
import { runRetention } from "./retention";
import { hasSpecialGrant, setSpecialGrant } from "./staff-accounts";
import { saveDriverDetails, setAdminPermissions, setUserRole } from "./users";
import { listAvailableVehicles } from "./vehicles";

const who = vi.hoisted(() => ({ user: {} as object, staff: {} as object }));
const google = vi.hoisted(() => ({
  access: [] as { ruleId: string; email: string; role: string }[],
}));
vi.mock("@/server/auth", () => ({
  requireUser: async () => ({ user: who.user }),
  requireAdmin: async () => ({ user: who.staff }),
}));
vi.mock("@/server/email", () => import("@/test/fake-email"));
vi.mock("./staff-alerts", () => ({ alertStaff: vi.fn() }));
vi.mock("./google-calendar", () => ({
  listCalendarAccess: async () => google.access,
  shareCalendar: async (email: string, role: string) => {
    google.access.push({ ruleId: `user:${email}`, email, role });
    return null;
  },
  unshareCalendar: async (ruleId: string) => {
    google.access = google.access.filter((rule) => rule.ruleId !== ruleId);
    return null;
  },
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/i18n/navigation", () => ({ redirect: () => ({}) }));

const HOUR = 3_600_000;
const NO_KEYS = { ok: false, error: "licenseNotVerified" };
let staff: Staff;
let car: Car;

const accountOf = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });
const pay = (id: string) => recordCounterPayment(id, byCard(staff), new Date());
const inspect = (id: string, kind: "PICKUP" | "RETURN", over = {}) =>
  recordInspection(staff, id, kind, report(over), []);
const at = (now: Date) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
};
async function book(userId: string, start: Date, end: Date) {
  const period = { start, end };
  const total = summaryTotal(car, period);
  const result = await createBooking(userId, car.id, period, total, terms(), "fr", new Date());
  if (!result.ok) throw new Error(result.error);
  return result.booking.id;
}

beforeEach(async () => {
  await resetDatabase();
  google.access = [];
  staff = await makeStaff();
  who.staff = staff;
  car = await makeVehicle();
});
afterEach(() => vi.useRealTimers());
afterAll(() => prisma.$disconnect());

describe("licence check before the keys", () => {
  /** Someone orders without signing in, with the address of a customer already checked. */
  async function orderOnAccountOf(email: string, driver: Partial<typeof driverDetails>) {
    const order = guestOrder(car, email, { start: inDays(1), end: inDays(3) });
    const result = await createGuestBooking(
      { ...order, driver: { ...driverDetails, ...driver } },
      "fr",
      new Date(),
    );
    if (!result.ok) throw new Error(result.error);
    expect(await confirmBookingByLink(result.booking.id, new Date())).toBe("confirmed");
    await pay(result.booking.id);
    return result.booking.id;
  }

  it("is the driver's of the contract, not the account's", async () => {
    const holder = await makeVerifiedCustomer();
    const id = await orderOnAccountOf(holder.email, { licenseNumber: "NEVERSEEN" });
    expect(await inspect(id, "PICKUP")).toEqual(NO_KEYS);
    // Way out: that driver's details on the file, then checked.
    await saveDriverDetails(holder.id, { ...driverDetails, licenseNumber: "NEVERSEEN" });
    const { updatedAt } = await accountOf(holder.id);
    expect(await verifyBookingLicenseAction(id, updatedAt)).toEqual({});
    expect(await inspect(id, "PICKUP")).toMatchObject({ ok: true });
  });

  it("compares the birth date when the number was left blank", async () => {
    const holder = await makeVerifiedCustomer();
    const other = await orderOnAccountOf(holder.email, { licenseNumber: null });
    expect(await inspect(other, "PICKUP")).toEqual(NO_KEYS);
    car = await makeVehicle();
    const { birthDate } = await accountOf(holder.id);
    const own = await orderOnAccountOf(holder.email, {
      licenseNumber: null,
      birthDate: birthDate!,
    });
    expect(await inspect(own, "PICKUP")).toMatchObject({ ok: true });
  });

  it("does not certify details saved after the page was read", async () => {
    const { id } = await makeCustomer();
    const booking = await book(id, inDays(1), inDays(3));
    const { updatedAt } = await accountOf(id);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await saveDriverDetails(id, { ...driverDetails, licenseNumber: "SWAPPED" });
    expect((await verifyBookingLicenseAction(booking, updatedAt)).error).toBeDefined();
    expect((await accountOf(id)).licenseVerifiedAt).toBeNull();
  });
});

describe("special right to delete a booking (D64)", () => {
  it("waits for the car to be back", async () => {
    const developer = await makeStaff("DEVELOPER");
    await setSpecialGrant(developer.id, staff.id, "DELETE_BOOKINGS", true);
    const id = await book((await makeVerifiedCustomer()).id, inDays(1), inDays(3));
    await pay(id);
    expect(await inspect(id, "PICKUP")).toMatchObject({ ok: true });
    expect(await deleteBookingAction(id, "fr")).toEqual({ error: "alreadyPickedUp" });
    const period = { start: inDays(5), end: inDays(6) };
    expect(await listAvailableVehicles({ period })).toHaveLength(0);
    expect(await inspect(id, "RETURN")).toMatchObject({ ok: true });
    await deleteBookingAction(id, "fr");
    expect(await prisma.booking.count()).toBe(0);
  });

  it("does not come back with a new hiring", async () => {
    const [developer, owner] = [await makeStaff("DEVELOPER"), await makeStaff("OWNER")];
    await prisma.user.update({ where: { id: staff.id }, data: { emailVerified: true } });
    await setSpecialGrant(developer.id, staff.id, "DELETE_BOOKINGS", true);
    const actor = { id: owner.id, role: "OWNER" };
    expect(await setUserRole(actor, staff.id, "CLIENT")).toMatchObject({ ok: true });
    expect(await setUserRole(actor, staff.id, "ADMIN")).toMatchObject({ ok: true });
    await setAdminPermissions(owner.id, staff.id, ["BOOKINGS"]);
    expect(await hasSpecialGrant(staff.id, "DELETE_BOOKINGS")).toBe(false);
  });
});

describe("customer files", () => {
  it("leave the team's own papers out", async () => {
    const owner = await makeStaff("OWNER");
    const customer = await makeCustomer();
    const { email } = await accountOf(owner.id);
    expect(await findClientByEmail(email)).toBeNull();
    expect(await getClient(owner.id)).toBeNull();
    expect((await getClient(customer.id))?.id).toBe(customer.id);
  });

  it("never keep a driver on the file shared by the paper rentals", async () => {
    const shared = await paperRentalsClient("Location papier", "fr");
    const saving = saveClientDriverAction(
      shared,
      {},
      form({
        phone: "0692 12 34 56",
        birthDate: "1980-01-01",
        addressLine: "9 rue Bertin",
        postalCode: "97400",
        city: "Saint-Denis",
        country: "FR",
        licenseNumber: "AB123456",
        idDocumentNumber: "ID998",
        licenseIssuedOn: "2000-01-01",
        licenseExpiresOn: "",
      }),
    );
    await expect(saving).rejects.toThrow("Not a customer");
    expect((await accountOf(shared)).licenseNumber).toBeNull();
  });
});

describe("account deletion", () => {
  it("by the customer waits for an open accident", async () => {
    const customer = await makeVerifiedCustomer();
    who.user = customer;
    const [start, end] = [inDays(1), inDays(2)];
    const id = await book(customer.id, start, end);
    at(start);
    await pay(id);
    await inspect(id, "PICKUP");
    at(end);
    await reportIncident(staff, id, {
      kind: "ACCIDENT",
      occurredAt: new Date(),
      place: "RN1",
      description: "Bump",
      thirdParty: null,
      policeReport: null,
      towed: false,
      holdVehicle: false,
    });
    expect(await inspect(id, "RETURN", { mileageKm: 10_100 })).toMatchObject({ ok: true });
    expect(await deleteAccountAction("fr")).toEqual({ error: "activeBooking" });
    expect((await accountOf(customer.id)).deletedAt).toBeNull();
    await prisma.bookingIncident.updateMany({
      data: {
        status: "CLOSED",
        closingNote: "Settled",
        closedAt: new Date(),
        closedByName: "Staff",
      },
    });
    await deleteAccountAction("fr");
    expect((await accountOf(customer.id)).deletedAt).not.toBeNull();
  });

  it("ends, once the archives are due, with no name left in the free texts", async () => {
    const { id } = await makeCustomer();
    const day = (n: number) => new Date(`2026-02-0${n}T06:00:00Z`);
    const secret = "Mme Tiers";
    await prisma.booking.create({
      data: {
        reference: "LOC-RET001",
        vehicleId: car.id,
        userId: id,
        status: "COMPLETED",
        startAt: day(1),
        endAt: day(5),
        totalCents: 10_000,
        dailyRateCents: 4000,
        depositCents: 0,
        incidents: {
          create: {
            vehicleId: car.id,
            kind: "ACCIDENT",
            occurredAt: day(2),
            description: secret,
            place: secret,
            thirdParty: secret,
            policeReport: secret,
            status: "CLOSED",
            createdByName: "Staff",
            closedByName: "Staff",
            closingNote: secret,
            closedAt: day(5),
          },
        },
        charges: {
          create: {
            kind: "FUEL",
            amountCents: 500,
            quantity: 1,
            note: secret,
            createdByStaffName: "Staff",
          },
        },
        cancellationRequests: { create: { message: secret, status: "APPROVED" } },
      },
    });
    await prisma.user.update({
      where: { id },
      data: { deletedAt: day(6), email: "deleted-x@deleted.invalid" },
    });
    expect((await runRetention(new Date("2060-03-01T00:00:00Z"))).archivedAccounts).toBe(1);
    const left = JSON.stringify([
      await prisma.bookingIncident.findMany(),
      await prisma.bookingCharge.findMany(),
      await prisma.cancellationRequest.findMany(),
    ]);
    expect(await prisma.bookingIncident.count()).toBe(1);
    expect(left).not.toContain(secret);
  });
});

it("a no-show does not rate a car never driven", async () => {
  const customer = await makeVerifiedCustomer();
  who.user = customer;
  const [start, end] = [inDays(1), inDays(2)];
  const missed = await book(customer.id, start, end);
  car = await makeVehicle();
  const driven = await book(customer.id, start, end);
  at(start);
  await pay(driven);
  expect(await inspect(driven, "PICKUP")).toMatchObject({ ok: true });
  at(new Date(+end + HOUR));
  expect(await rateBookingAction(missed, {}, form({ stars: "1" }))).toHaveProperty("error");
  expect(await rateBookingAction(driven, {}, form({ stars: "5" }))).not.toHaveProperty("error");
});

it("leaving the team takes the calendar away, asked for or already shared (D43)", async () => {
  const owner = { ...(await makeStaff("OWNER")), role: "OWNER" };
  const { email } = await accountOf(staff.id);
  await requestCalendarAccess(staff, email);
  const [first] = await listCalendarRequests();
  expect(await grantCalendarRequest(owner, first.id, "reader")).toBeNull();
  expect(google.access).toHaveLength(1);

  await requestCalendarAccess(staff, "private@example.test");
  const [pending] = await listCalendarRequests();
  expect(await setUserRole(owner, staff.id, "CLIENT")).toMatchObject({ ok: true });
  await withdrawFormerMemberCalendar(owner, staff.id);
  expect(google.access).toHaveLength(0);
  expect(await listCalendarRequests()).toHaveLength(0);
  expect(await grantCalendarRequest(owner, pending.id, "reader")).toBe("statusChanged");
});
