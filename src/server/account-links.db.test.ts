// Who an emailed link lets in, and what it proves. The real Better Auth instance is driven through
// its HTTP handler: only the mail transport is replaced.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { browser, passkey } from "@/test/auth-browser";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { lastLink, outbox } from "@/test/fake-email";
import { byCard, driverDetails, guestOrder, makeStaff, report, terms, wait } from "@/test/rental";
import { confirmBookingByLink } from "./booking-confirmation";
import { createBooking, expireStaleBookings, recordCounterPayment } from "./bookings";
import { recordInspection } from "./fleet-care";
import { createGuestBooking } from "./guest-booking";
import { deleteUserAccount, saveDriverDetails, setUserRole, verifyLicense } from "./users";

vi.mock("@/server/email", () => import("@/test/fake-email"));
vi.mock("./staff-alerts", () => ({ alertStaff: vi.fn() }));

const OWNER_OF_ADDRESS = "victim@example.test";
const INTRUDER = "intruder@example.test";
const profile = { callbackURL: "/fr/account/profile" };

const open = () => browser(auth.handler);
const verifyLink = (to: string) => lastLink(to, "/verify-email");
const userOf = (email: string) => prisma.user.findUniqueOrThrow({ where: { email } });

async function signUp(email: string, password: string) {
  const b = open();
  const { status } = await b.post("/sign-up/email", { email, password, name: "Jean Dupont" });
  expect(status).toBe(200);
  return b;
}

const askReset = (email: string) =>
  open().post("/request-password-reset", { email, redirectTo: "/fr/reset-password" });

async function useReset(email: string, newPassword: string) {
  const token = /reset-password\/([^?]+)/.exec(lastLink(email, "/reset-password/"))![1];
  return open().post("/reset-password", { token, newPassword });
}

async function bookAsGuest(email: string, createAccount = false) {
  const period = { start: inDays(10), end: inDays(12) };
  const order = { ...guestOrder(await makeVehicle(), email, period), createAccount };
  const result = await createGuestBooking(order, "fr", new Date());
  if (!result.ok) throw new Error(result.error);
  return result.booking.id;
}

beforeEach(async () => {
  await resetDatabase();
  outbox.length = 0;
});
afterAll(() => prisma.$disconnect());

describe("change of address link", () => {
  it("is void once the real owner of the address has reset the password", async () => {
    const intruder = await signUp(OWNER_OF_ADDRESS, "intruder-pass-1");
    await intruder.post("/change-email", { newEmail: INTRUDER, ...profile });
    const kept = verifyLink(INTRUDER);

    await askReset(OWNER_OF_ADDRESS);
    expect((await useReset(OWNER_OF_ADDRESS, "owner-own-pass-1")).status).toBe(200);
    const { id } = await userOf(OWNER_OF_ADDRESS);

    const other = open();
    expect((await other.get(kept)).location).toContain("/sign-in?link=outdated");
    expect(await other.session()).toBeNull();
    // Even signed in to the account, as its owner tricked into the click would be.
    const owner = open();
    await owner.post("/sign-in/email", { email: OWNER_OF_ADDRESS, password: "owner-own-pass-1" });
    expect((await owner.get(kept)).location).toContain("link=outdated");
    expect((await userOf(OWNER_OF_ADDRESS)).id).toBe(id);
  });

  it("does not open an account created on the address afterwards", async () => {
    const intruder = await signUp(OWNER_OF_ADDRESS, "intruder-pass-1");
    await intruder.post("/change-email", { newEmail: "second@example.test", ...profile });
    const kept = verifyLink("second@example.test");
    await wait(1100);
    await intruder.post("/change-email", { newEmail: INTRUDER, ...profile });
    await intruder.get(verifyLink(INTRUDER)); // frees the first address
    expect(await prisma.user.count({ where: { email: OWNER_OF_ADDRESS } })).toBe(0);

    expect(await confirmBookingByLink(await bookAsGuest(OWNER_OF_ADDRESS), new Date())).toBe(
      "confirmed",
    );
    const other = open();
    await other.get(kept);
    expect(await other.session()).toBeNull();
    expect((await userOf(OWNER_OF_ADDRESS)).licenseNumber).toBe(driverDetails.licenseNumber);
  });

  it("works for the signed-in owner only", async () => {
    const owner = await signUp("me@example.test", "my-own-pass-1");
    await owner.get(verifyLink("me@example.test"));
    await wait(1100); // a link asked in the very second of the sign-up is void
    await owner.post("/change-email", { newEmail: "new@example.test", ...profile });
    await owner.get(verifyLink("me@example.test")); // approved from the present address
    const link = verifyLink("new@example.test");

    const stranger = open();
    const answer = await stranger.get(link);
    expect(answer.location).toMatch(/\/sign-in\?link=signIn$/);
    expect(await stranger.session()).toBeNull();
    expect(await prisma.user.count({ where: { email: "new@example.test" } })).toBe(0);

    await owner.get(link);
    expect((await owner.session())?.user.email).toBe("new@example.test");
  });
});

describe("confirmation of an address", () => {
  it("does not hand a pre-registered account over to whoever chose its password", async () => {
    const intruder = await signUp(OWNER_OF_ADDRESS, "intruder-pass-1");
    const key = passkey();
    expect((await key.register(intruder)).status).toBe(200);

    // The real owner clicks the link received, then chooses a password.
    await open().get(verifyLink(OWNER_OF_ADDRESS));
    expect((await userOf(OWNER_OF_ADDRESS)).emailVerified).toBe(false);
    await askReset(OWNER_OF_ADDRESS);
    await useReset(OWNER_OF_ADDRESS, "owner-own-pass-1");

    const other = open();
    await key.signIn(other);
    expect(await other.session()).toBeNull();
    expect(await prisma.passkey.count()).toBe(0);
    expect(await intruder.session()).toBeNull();
  });

  it("asks to sign in, then goes on to the confirmation", async () => {
    await signUp("me@example.test", "my-own-pass-1");
    const link = verifyLink("me@example.test");
    const phone = open();
    const { location } = await phone.get(link);
    const target = new URL(location!, "http://localhost:3000");
    expect(target.searchParams.get("link")).toBe("signIn");
    const next = target.searchParams.get("next")!;
    expect(next.startsWith("/api/auth/verify-email?")).toBe(true);

    await phone.post("/sign-in/email", { email: "me@example.test", password: "my-own-pass-1" });
    await phone.get(`http://localhost:3000${next}`);
    expect((await userOf("me@example.test")).emailVerified).toBe(true);
  });
});

describe("password link", () => {
  it("does not confirm a booking made after it was sent", async () => {
    const { id } = await makeCustomer(); // no password yet
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id } });
    await askReset(email);
    const strangers = await bookAsGuest(email);
    expect((await useReset(email, "owner-own-pass-1")).status).toBe(200);
    const { status } = await prisma.booking.findUniqueOrThrow({ where: { id: strangers } });
    expect(status).toBe("PENDING");
  });

  it("confirms the booking it was sent for", async () => {
    const id = await bookAsGuest("a@example.test", true);
    expect((await useReset("a@example.test", "my-own-pass-1")).status).toBe(200);
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id },
      include: { user: true },
    });
    expect(booking.status).toBe("CONFIRMED");
    expect(booking.user.licenseNumber).toBe(driverDetails.licenseNumber);
  });

  it("does not reopen an account deleted in the meantime", async () => {
    const { id } = await makeCustomer();
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id } });
    await prisma.booking.updateMany({
      where: { id: await bookAsGuest(email) },
      data: { status: "CANCELLED" }, // kept as an archive
    });
    await askReset(email);
    expect(await deleteUserAccount(id, new Date())).toMatchObject({ ok: true });
    await useReset(email, "after-erasure-1");
    const b = open();
    await b.post("/sign-in/email", {
      email: (await prisma.user.findUniqueOrThrow({ where: { id } })).email,
      password: "after-erasure-1",
    });
    expect(await b.session()).toBeNull();
  });

  it("drops the driver details of a visitor who never proved the address", async () => {
    const email = "future@example.test";
    await bookAsGuest(email);
    await expireStaleBookings(new Date(Date.now() + 3_600_000));
    await askReset(email);
    await useReset(email, "owner-own-pass-1");
    const owner = await userOf(email);
    expect([owner.emailVerified, owner.licenseNumber, owner.phone]).toEqual([true, null, null]);
  });
});

describe("account made on someone else's behalf", () => {
  it("does not join the team before its address is proven", async () => {
    const owner = await makeStaff("OWNER");
    await signUp("recruit@agency.test", "intruder-pass-1");
    const { id } = await userOf("recruit@agency.test");
    const actor = { id: owner.id, role: "OWNER" };
    expect(await setUserRole(actor, id, "ADMIN")).toEqual({ ok: false, error: "unverifiedStaff" });
    await prisma.user.update({ where: { id }, data: { emailVerified: true } });
    expect(await setUserRole(actor, id, "ADMIN")).toMatchObject({ ok: true });
  });

  it("cannot take an address the agency makes up for a customer without e-mail", async () => {
    const answer = await open().post("/sign-up/email", {
      email: "Contrat-Papier@sans-email.invalid",
      password: "a-long-password-1",
      name: "Jean Dupont",
    });
    expect(answer.status).toBe(400);
    expect(await prisma.user.count()).toBe(0);
  });
});

it("a renamed account has its licence checked again before the keys", async () => {
  const staff = await makeStaff();
  const b = await signUp("a@example.test", "long-password-1");
  const { id } = await prisma.user.update({
    where: { email: "a@example.test" },
    data: { emailVerified: true },
  });
  await saveDriverDetails(id, driverDetails);
  const { updatedAt } = await userOf("a@example.test");
  expect(await verifyLicense(staff, id, new Date(), updatedAt)).toMatchObject({ ok: true });

  expect((await b.post("/update-user", { name: "Bruno Sans-Permis" })).status).toBe(200);
  expect((await userOf("a@example.test")).licenseVerifiedAt).toBeNull();

  const car = await makeVehicle();
  const period = { start: inDays(1), end: inDays(2) };
  const total = summaryTotal(car, period);
  const order = await createBooking(id, car.id, period, total, terms(), "fr", new Date());
  if (!order.ok) throw new Error(order.error);
  await recordCounterPayment(order.booking.id, byCard(staff), new Date());
  expect(await recordInspection(staff, order.booking.id, "PICKUP", report(), [])).toEqual({
    ok: false,
    error: "licenseNotVerified",
  });
});
