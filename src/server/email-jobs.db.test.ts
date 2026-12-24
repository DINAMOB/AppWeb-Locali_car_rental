import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";

// Emails of the scheduled task (/api/cron/bookings) and of the account deletion: never twice when
// two runs overlap, never a deletion without its warning, the day-before reminder with Stripe on.

const sent = vi.hoisted(() => ({ emails: [] as { to: string; subject: string }[], fail: false }));
vi.mock("./email", () => ({
  sendEmail: vi.fn(async (email: { to: string; subject: string }) => {
    if (sent.fail) throw new Error("SMTP down");
    sent.emails.push(email);
  }),
  sendEmailAfterResponse: vi.fn((email: { to: string; subject: string }) => {
    sent.emails.push(email);
  }),
  sendEmailsAfterResponse: vi.fn((emails: { to: string; subject: string }[]) => {
    sent.emails.push(...emails);
  }),
}));
const stripe = vi.hoisted(() => ({ on: false }));
vi.mock("./stripe", () => ({ getStripe: () => (stripe.on ? {} : null) }));

const { runScheduledDeletions, scheduleAccountDeletion } = await import("./account-deletion");
const { createBooking } = await import("./bookings");
const { sendDepositReminders } = await import("./deposits");
const { cronStep, withCronLock } = await import("./cron-lock");
const { sendSignReminders } = await import("./staff-alerts");
const { deleteUserAccount } = await import("./users");

beforeEach(async () => {
  await resetDatabase();
  sent.emails = [];
  sent.fail = false;
  stripe.on = false;
});
afterAll(() => prisma.$disconnect());

async function book(userId: string, start: Date, end: Date) {
  const car = await makeVehicle();
  const period = { start, end };
  const booked = await createBooking(
    userId,
    car.id,
    period,
    summaryTotal(car, period),
    { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
    "fr",
    new Date(),
  );
  if (!booked.ok) throw new Error(`booking refused: ${booked.error}`);
  return booked.booking;
}

describe("scheduleAccountDeletion", () => {
  it("schedules nothing when the warning email fails, and warns on the retry", async () => {
    const { id } = await makeCustomer();
    sent.fail = true;
    expect(await scheduleAccountDeletion(id, new Date())).toEqual({
      ok: false,
      error: "deletionEmailFailed",
    });
    const after = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(after.deletionScheduledAt).toBeNull();

    sent.fail = false;
    expect((await scheduleAccountDeletion(id, new Date())).ok).toBe(true);
    expect(sent.emails).toHaveLength(1);
  });
});

describe("runScheduledDeletions", () => {
  it("deletes and emails once when two runs overlap", async () => {
    const { id } = await makeCustomer();
    await prisma.user.update({
      where: { id },
      data: { deletionScheduledAt: new Date(Date.now() - 60_000) },
    });
    const now = new Date();
    const [a, b] = await Promise.all([runScheduledDeletions(now), runScheduledDeletions(now)]);
    expect(a.deleted + b.deleted).toBe(1);
    expect(a.blocked + b.blocked).toBe(0);
    expect(sent.emails).toHaveLength(1);
    expect(await prisma.user.findUnique({ where: { id } })).toBeNull();
    expect(await prisma.auditLog.count({ where: { targetId: id } })).toBe(1);
  });

  it("keeps a refused one scheduled for the next run", async () => {
    const { id } = await makeCustomer();
    await book(id, inDays(3), inDays(5));
    const at = new Date(Date.now() - 60_000);
    await prisma.user.update({ where: { id }, data: { deletionScheduledAt: at } });
    expect(await runScheduledDeletions(new Date())).toEqual({ deleted: 0, blocked: 1 });
    const user = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(user.deletionScheduledAt).toEqual(at);
    expect(sent.emails).toHaveLength(0);
  });
});

describe("deleteUserAccount", () => {
  it("does not archive an account twice", async () => {
    const { id } = await makeCustomer();
    const booking = await book(id, inDays(3), inDays(5));
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" } });
    expect(await deleteUserAccount(id, new Date())).toEqual({ ok: true });
    const archived = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(await deleteUserAccount(id, new Date())).toEqual({ ok: false, error: "unknownUser" });
    const again = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(again.deletedAt).toEqual(archived.deletedAt);
    expect(await deleteUserAccount("00000000-0000-4000-8000-000000000000", new Date())).toEqual({
      ok: false,
      error: "unknownUser",
    });
  });
});

describe("sendDepositReminders", () => {
  it("sends the day-before reminder of a counter deposit when Stripe is configured", async () => {
    stripe.on = true;
    const { id } = await makeCustomer();
    const booking = await book(id, new Date(Date.now() + 12 * 3_600_000), inDays(3));
    // Twelve hours from now may be at night (D62): accepted by staff, whatever the time of the run.
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "CONFIRMED" } });
    const now = new Date();
    const [a, b] = await Promise.all([sendDepositReminders(now), sendDepositReminders(now)]);
    expect(a + b).toBe(1);
    expect(sent.emails).toHaveLength(1);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.depositReminders).toBe(2);
  });
});

describe("sendSignReminders", () => {
  it("alerts the staff once when two runs overlap", async () => {
    await prisma.user.create({
      data: { name: "Owner", email: "owner@example.test", emailVerified: true, role: "OWNER" },
    });
    const { id } = await makeCustomer();
    const booking = await book(id, inDays(3), inDays(5));
    await prisma.booking.update({
      where: { id: booking.id },
      data: { createdAt: new Date(Date.now() - 3 * 3_600_000) },
    });
    const now = new Date();
    const [a, b] = await Promise.all([sendSignReminders(now), sendSignReminders(now)]);
    expect(a + b).toBeLessThanOrEqual(1);
    expect(sent.emails.length).toBe(a + b);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.signReminderSentAt).toEqual(now);
  });
});

describe("withCronLock", () => {
  it("runs one task at a time, then frees the lock", async () => {
    let release = () => {};
    const first = withCronLock(
      "test",
      () => new Promise<string>((r) => (release = () => r("done"))),
    );
    await new Promise((r) => setTimeout(r, 200));
    expect(await withCronLock("test", async () => "second")).toBeNull();
    release();
    expect(await first).toBe("done");
    expect(await withCronLock("test", async () => "third")).toBe("third");
  });

  it("keeps going after a failing step", async () => {
    const failing = await cronStep("failing", async () => {
      throw new Error("boom");
    });
    expect(failing).toEqual({ error: true });
  });
});
