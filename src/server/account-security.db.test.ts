import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { makeCustomer, resetDatabase } from "@/test/db";
import { resetTwoFactor } from "./staff-accounts";
import { saveDriverDetails } from "./users";

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const driver = {
  phone: "+262692000000",
  birthDate: new Date("1985-05-01T00:00:00Z"),
  addressLine: "1 rue de Paris",
  postalCode: "97400",
  city: "Saint-Denis",
  country: "FR",
  licenseNumber: "LIC",
  idDocumentNumber: null,
  licenseIssuedOn: new Date("2005-06-01T00:00:00Z"),
  licenseExpiresOn: null,
};

async function verifiedDriver() {
  const { id } = await makeCustomer();
  await saveDriverDetails(id, driver);
  await prisma.user.update({ where: { id }, data: { licenseVerifiedAt: new Date() } });
  return id;
}

const verifiedAt = async (id: string) =>
  (await prisma.user.findUniqueOrThrow({ where: { id }, select: { licenseVerifiedAt: true } }))
    .licenseVerifiedAt;

describe("saveDriverDetails", () => {
  it("keeps the check when nothing the agency checked changes", async () => {
    const id = await verifiedDriver();
    const saved = await saveDriverDetails(id, { ...driver, city: "Saint-Pierre" });
    expect(saved).toEqual({ licenseChanged: false, verificationCleared: false });
    expect(await verifiedAt(id)).not.toBeNull();
  });

  it("erases it when the birth date changes (young driver rule)", async () => {
    const id = await verifiedDriver();
    const saved = await saveDriverDetails(id, {
      ...driver,
      birthDate: new Date("1975-05-01T00:00:00Z"),
    });
    expect(saved).toEqual({ licenseChanged: true, verificationCleared: true });
    expect(await verifiedAt(id)).toBeNull();
  });
});

describe("resetTwoFactor", () => {
  it("also removes the passkeys, which would open the back office without a code", async () => {
    const actor = await makeCustomer();
    const { id } = await makeCustomer();
    await prisma.user.update({ where: { id }, data: { role: "ADMIN", twoFactorEnabled: true } });
    await prisma.passkey.create({
      data: {
        userId: id,
        publicKey: "key",
        credentialID: "cred",
        counter: 0,
        deviceType: "singleDevice",
        backedUp: false,
      },
    });
    expect(await resetTwoFactor(actor.id, id)).toEqual({ ok: true });
    expect(await prisma.passkey.count({ where: { userId: id } })).toBe(0);
  });
});
