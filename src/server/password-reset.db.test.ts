import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { createBooking } from "./bookings";
import { applyPasswordReset, hasPassword } from "./password-reset";

// What a clicked reset link changes (src/lib/auth.ts, onPasswordReset).

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

async function securedCustomer(emailVerified: boolean) {
  const { id } = await makeCustomer();
  await prisma.user.update({ where: { id }, data: { emailVerified, twoFactorEnabled: true } });
  await prisma.passkey.create({
    data: {
      userId: id,
      publicKey: "key",
      credentialID: `cred-${id}`,
      counter: 0,
      deviceType: "singleDevice",
      backedUp: false,
    },
  });
  await prisma.twoFactor.create({ data: { userId: id, secret: "s", backupCodes: "b" } });
  return id;
}

async function guestBooking(userId: string) {
  const car = await makeVehicle();
  const period = { start: inDays(3), end: inDays(5) };
  const booked = await createBooking(
    userId,
    car.id,
    period,
    summaryTotal(car, period),
    {
      termsVersion: TERMS.version,
      termsAcceptedAt: new Date(),
      expiresAt: new Date(Date.now() + 3_600_000),
    },
    "fr",
    new Date(),
  );
  if (!booked.ok) throw new Error(`booking refused: ${booked.error}`);
  expect(booked.booking.status).toBe("PENDING");
  return booked.booking.id;
}

const status = async (id: string) =>
  (await prisma.booking.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;

describe("applyPasswordReset", () => {
  it("drops passkeys and two-factor set up before the address was verified", async () => {
    const id = await securedCustomer(false);
    await applyPasswordReset({ id, emailVerified: false }, true, new Date());
    const user = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(user.emailVerified).toBe(true);
    expect(user.twoFactorEnabled).toBe(false);
    expect(await prisma.passkey.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.twoFactor.count({ where: { userId: id } })).toBe(0);
  });

  it("keeps those of an account already verified", async () => {
    const id = await securedCustomer(true);
    await applyPasswordReset({ id, emailVerified: true }, true, new Date());
    const user = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(user.twoFactorEnabled).toBe(true);
    expect(await prisma.passkey.count({ where: { userId: id } })).toBe(1);
    expect(await prisma.twoFactor.count({ where: { userId: id } })).toBe(1);
  });

  it("never confirms a pending booking of an account that had a password", async () => {
    const { id } = await makeCustomer();
    const bookingId = await guestBooking(id);
    expect(await applyPasswordReset({ id, emailVerified: true }, true, new Date())).toEqual([]);
    expect(await status(bookingId)).toBe("PENDING");
  });

  it("confirms it when the link was the 'choose your password' one", async () => {
    const { id } = await makeCustomer();
    const bookingId = await guestBooking(id);
    expect(await applyPasswordReset({ id, emailVerified: false }, false, new Date())).toEqual([
      bookingId,
    ]);
    expect(await status(bookingId)).toBe("CONFIRMED");
  });
});

describe("hasPassword", () => {
  it("tells an account with a password from one without", async () => {
    const { id } = await makeCustomer();
    expect(await hasPassword(id)).toBe(false);
    await prisma.account.create({
      data: { userId: id, providerId: "credential", accountId: id, password: "hash" },
    });
    expect(await hasPassword(id)).toBe(true);
  });
});
