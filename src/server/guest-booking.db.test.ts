import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";

// Booking without an account (D37): PENDING until the emailed link, confirmed once, released when
// the link lapses; a visitor never writes to an existing account nor gets its own discounts.

const sent = vi.hoisted(() => ({ emails: [] as { to: string }[], resets: [] as string[] }));
vi.mock("./email", () => ({
  sendEmail: vi.fn(async (email: { to: string }) => void sent.emails.push(email)),
  sendEmailAfterResponse: vi.fn((email: { to: string }) => void sent.emails.push(email)),
  sendEmailsAfterResponse: vi.fn((emails: { to: string }[]) => void sent.emails.push(...emails)),
}));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      requestPasswordReset: vi.fn(async ({ body }: { body: { email: string } }) => {
        sent.resets.push(body.email);
        return { status: true };
      }),
    },
  },
}));

const { createGuestBooking } = await import("./guest-booking");
const { confirmBookingByLink } = await import("./booking-confirmation");
const { createBooking, expireStaleBookings } = await import("./bookings");

type Car = Awaited<ReturnType<typeof makeVehicle>>;

const driver = {
  phone: "+262 692 11 22 33",
  birthDate: new Date("1980-01-01T00:00:00Z"),
  addressLine: "2 rue du Visiteur",
  postalCode: "97410",
  city: "Saint-Pierre",
  country: "FR",
  licenseNumber: "VISITOR1",
  idDocumentNumber: null,
  licenseIssuedOn: new Date("2000-01-01T00:00:00Z"),
  licenseExpiresOn: null,
};

let car: Car;

function guest(
  email: string,
  over: { name?: string; createAccount?: boolean; car?: Car; start?: Date; end?: Date } = {},
) {
  const target = over.car ?? car;
  const period = { start: over.start ?? inDays(10), end: over.end ?? inDays(12) };
  return createGuestBooking(
    {
      name: over.name ?? "Marie Visiteur",
      email,
      createAccount: over.createAccount ?? false,
      driver,
      vehicleId: target.id,
      period,
      expectedTotalCents: summaryTotal(target, period),
      terms: { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
    },
    "fr",
    new Date(),
  );
}

async function booked(result: Awaited<ReturnType<typeof guest>>) {
  if (!result.ok) throw new Error(result.error);
  return prisma.booking.findUniqueOrThrow({ where: { id: result.booking.id } });
}

beforeEach(async () => {
  await resetDatabase();
  sent.emails = [];
  sent.resets = [];
  car = await makeVehicle();
});

afterAll(() => prisma.$disconnect());

describe("new address", () => {
  it("creates the customer, holds the car PENDING and emails the confirmation link", async () => {
    const booking = await booked(await guest("  Marie@Example.TEST "));
    expect(booking.status).toBe("PENDING");
    expect(booking.expiresAt).not.toBeNull();
    expect(booking.expiresAt!.getTime()).toBeLessThanOrEqual(booking.startAt.getTime());
    const user = await prisma.user.findUniqueOrThrow({ where: { id: booking.userId } });
    expect(user).toMatchObject({
      email: "marie@example.test",
      role: "CLIENT",
      emailVerified: false,
      phone: driver.phone,
      city: "Saint-Pierre",
    });
    expect(sent.emails.map((e) => e.to)).toEqual(["marie@example.test"]);
    expect(sent.resets).toEqual([]);
  });

  it("sends the 'choose your password' link instead when an account is asked for", async () => {
    await booked(await guest("marie@example.test", { createAccount: true }));
    expect(sent.resets).toEqual(["marie@example.test"]);
    expect(sent.emails).toEqual([]);
  });

  it("leaves no customer behind when the booking is refused", async () => {
    const other = await makeCustomer();
    const start = inDays(10);
    const end = inDays(12);
    const taken = await createBooking(
      other.id,
      car.id,
      { start, end },
      summaryTotal(car, { start, end }),
      { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
      "fr",
      new Date(),
    );
    expect(taken.ok).toBe(true);
    expect(await guest("marie@example.test")).toEqual({ ok: false, error: "unavailable" });
    expect(await prisma.user.count({ where: { email: "marie@example.test" } })).toBe(0);
    expect(sent.emails).toEqual([]);
  });

  it("refuses a name that is not a person's name, before writing anything", async () => {
    expect(await guest("marie@example.test", { name: "http://spam.example" })).toEqual({
      ok: false,
      error: "invalidContact",
    });
    expect(await guest("not-an-address", {})).toEqual({ ok: false, error: "invalidContact" });
    expect(await prisma.user.count()).toBe(0);
  });

  it("holds one booking per address waiting for its link", async () => {
    await booked(await guest("marie@example.test"));
    const second = await makeVehicle();
    expect(await guest("marie@example.test", { car: second })).toEqual({
      ok: false,
      error: "tooManyPending",
    });
  });
});

describe("confirmation link", () => {
  it("confirms once and proves the address", async () => {
    const booking = await booked(await guest("marie@example.test"));
    expect(await confirmBookingByLink(booking.id, new Date())).toBe("confirmed");
    const after = await prisma.booking.findUniqueOrThrow({
      where: { id: booking.id },
      include: { user: true },
    });
    expect(after.status).toBe("CONFIRMED");
    expect(after.expiresAt).toBeNull();
    expect(after.user.emailVerified).toBe(true);
    // A second click changes nothing.
    expect(await confirmBookingByLink(booking.id, new Date())).toBe("already");
  });

  it("never proves an address whose account has a password chosen before", async () => {
    const owner = await makeCustomer();
    const { email } = await prisma.user.update({
      where: { id: owner.id },
      data: { emailVerified: true },
    });
    await prisma.account.create({
      data: { userId: owner.id, providerId: "credential", accountId: owner.id, password: "hash" },
    });
    const booking = await booked(await guest(email));
    // The password was chosen meanwhile, address still unproven: the click proves who reads the
    // mail, not who chose that password.
    await prisma.user.update({ where: { id: owner.id }, data: { emailVerified: false } });
    expect(await confirmBookingByLink(booking.id, new Date())).toBe("confirmed");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(user.emailVerified).toBe(false);
  });

  it("lapses after its window: the car is free again, the link says expired", async () => {
    const booking = await booked(await guest("marie@example.test"));
    const late = new Date(booking.expiresAt!.getTime() + 60_000);
    // Not swept yet: the link already refuses.
    expect(await confirmBookingByLink(booking.id, late)).toBe("expired");
    expect(await expireStaleBookings(late)).toBe(1);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(row).toMatchObject({ status: "CANCELLED", cancelReason: "notConfirmed" });
    expect(await confirmBookingByLink(booking.id, new Date())).toBe("expired");
    // Someone else may now book those days.
    expect((await guest("paul@example.test", { name: "Paul Autre" })).ok).toBe(true);
  });
});

describe("existing account", () => {
  it("books for it without ever changing its profile", async () => {
    const owner = await makeCustomer();
    const before = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    const booking = await booked(await guest(before.email, { name: "Quelqu Un" }));
    expect(booking.userId).toBe(owner.id);
    expect(booking.status).toBe("PENDING");
    // The visitor's details are frozen on the booking only.
    expect(booking.driverName).toBe("Quelqu Un");
    const after = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(after).toMatchObject({
      name: before.name,
      phone: before.phone,
      addressLine: before.addressLine,
      city: before.city,
      licenseNumber: before.licenseNumber,
      birthDate: before.birthDate,
    });
  });

  it("does not apply the account's own discount", async () => {
    const owner = await makeCustomer();
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    await prisma.discount.create({ data: { name: "Fidélité", percent: 20, userId: owner.id } });
    const booking = await booked(await guest(email));
    expect(booking.discountCents).toBe(0);
    expect(booking.totalCents).toBe(2 * car.dailyRateCents);
  });

  it("refuses a staff address, an account being deleted, and one never confirmed with a password", async () => {
    const admin = await prisma.user.create({
      data: { name: "Admin", email: "admin@example.test", role: "ADMIN" },
    });
    expect(await guest(admin.email)).toEqual({ ok: false, error: "emailTaken" });

    const leaving = await makeCustomer();
    const { email: leavingEmail } = await prisma.user.update({
      where: { id: leaving.id },
      data: { deletionScheduledAt: inDays(2) },
    });
    expect(await guest(leavingEmail)).toEqual({ ok: false, error: "accountBeingDeleted" });

    const squatter = await makeCustomer();
    const { email: squatterEmail } = await prisma.user.update({
      where: { id: squatter.id },
      data: { emailVerified: false },
    });
    await prisma.account.create({
      data: {
        userId: squatter.id,
        providerId: "credential",
        accountId: squatter.id,
        password: "hash",
      },
    });
    expect(await guest(squatterEmail)).toEqual({ ok: false, error: "signInToBook" });

    expect(await prisma.booking.count()).toBe(0);
    expect(sent.emails).toEqual([]);
  });
});
