import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { confirmBookingByLink } from "./booking-confirmation";
import {
  approveNightBooking,
  cancelBooking,
  createBooking,
  expireStaleBookings,
  getDriverProfile,
} from "./bookings";
import { applyPasswordReset } from "./password-reset";
import { bookingReceivedEmail, nightBookingApprovedEmail } from "./email-templates";
import { getLegalInfo } from "./legal-documents";
import { isVehicleFree } from "./vehicles";

const sent = vi.hoisted(() => ({
  emails: [] as { to: string; template?: string; text: string }[],
}));
vi.mock("./email", () => ({
  sendEmailAfterResponse: vi.fn((email: (typeof sent.emails)[number]) => {
    sent.emails.push(email);
  }),
}));

// Online bookings with a pick-up or a return between 19:00 and 07:00 (D62). inDays is 10:00 at the
// agency: 10 hours later is 20:00.

let customer: { id: string };
let car: Awaited<ReturnType<typeof makeVehicle>>;

const night = { start: inDays(10, 10), end: inDays(12) };
const day = { start: inDays(10), end: inDays(12) };

async function book(period: { start: Date; end: Date }, extra = {}) {
  const result = await createBooking(
    customer.id,
    car.id,
    period,
    summaryTotal(car, period),
    { termsVersion: TERMS.version, termsAcceptedAt: new Date(), ...extra },
    "fr",
    new Date(),
  );
  if (!result.ok) throw new Error(result.error);
  return result.booking;
}

/** Booked without an account: waits for its emailed link first. */
const asGuest = async () => ({
  expiresAt: new Date(Date.now() + 20 * 60_000),
  driver: await getDriverProfile(customer.id),
});

const row = (id: string) => prisma.booking.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  await resetDatabase();
  sent.emails = [];
  customer = await makeCustomer();
  car = await makeVehicle();
});

afterAll(() => prisma.$disconnect());

describe("night bookings", () => {
  it("wait for staff online, for a night pick-up or a night return, never by day", async () => {
    expect(await book(day)).toMatchObject({ status: "CONFIRMED", needsApproval: false });
    car = await makeVehicle();
    expect(await book(night)).toMatchObject({ status: "PENDING", needsApproval: true });
    car = await makeVehicle();
    const lateReturn = { start: inDays(10), end: inDays(12, 10) };
    expect(await book(lateReturn)).toMatchObject({ status: "PENDING", needsApproval: true });
  });

  it("are confirmed at once when the agency takes them", async () => {
    const booking = await book(night, { createdByStaffName: "Agence" });
    expect(booking).toMatchObject({ status: "CONFIRMED", needsApproval: false });
  });

  it("are confirmed once accepted, and never cancelled afterwards", async () => {
    const { id } = await book(night);
    expect((await approveNightBooking(id, new Date())).ok).toBe(true);
    expect((await row(id)).status).toBe("CONFIRMED");
    expect((await approveNightBooking(id, new Date())).ok).toBe(false);
    expect(await expireStaleBookings(new Date(night.start.getTime() + 60_000))).toBe(0);
  });

  it("give staff one hour from the request, then are cancelled if nobody accepted", async () => {
    const requested = Date.now();
    const { id } = await book(night);
    const due = (await row(id)).approvalDueAt!;
    expect(Math.abs(due.getTime() - (requested + 60 * 60_000))).toBeLessThan(10_000);
    expect(await expireStaleBookings(new Date(due.getTime() - 60_000))).toBe(0);
    expect(await isVehicleFree(car.id, night)).toBe(false);
    expect((await approveNightBooking(id, due)).ok).toBe(false);
    expect(await expireStaleBookings(due)).toBe(1);
    expect(await row(id)).toMatchObject({ status: "CANCELLED", cancelReason: "notApproved" });
    // Told once, even if the task runs again.
    expect(await expireStaleBookings(due)).toBe(0);
    expect(sent.emails.map((e) => e.template)).toEqual(["nightBookingDeclined"]);
    expect(await isVehicleFree(car.id, night)).toBe(true);
  });

  it("wait for the emailed link, then for staff", async () => {
    const { id } = await book(night, await asGuest());
    expect((await approveNightBooking(id, new Date())).ok).toBe(false);
    expect((await row(id)).approvalDueAt).toBeNull(); // the hour starts with the click
    const clicked = new Date();
    expect(await confirmBookingByLink(id, clicked)).toBe("toApprove");
    expect(await row(id)).toMatchObject({
      status: "PENDING",
      expiresAt: null,
      approvalDueAt: new Date(clicked.getTime() + 60 * 60_000),
    });
    expect(await confirmBookingByLink(id, new Date())).toBe("waiting");
    expect((await approveNightBooking(id, new Date())).ok).toBe(true);
    expect(await confirmBookingByLink(id, new Date())).toBe("already");
  });

  it("are not confirmed by choosing a password either", async () => {
    const { id } = await book(night, await asGuest());
    const user = { id: customer.id, emailVerified: false };
    expect(await applyPasswordReset(user, false, new Date())).toEqual([id]);
    expect(await row(id)).toMatchObject({ status: "PENDING", expiresAt: null });
  });

  it("tell the customer when staff refuses, not when they cancelled themselves", async () => {
    const refused = await book(night);
    await cancelBooking(refused.id, { reason: "notApproved", note: null }, new Date(), "Agence");
    expect(sent.emails).toHaveLength(1);
    expect(sent.emails[0].text).toContain(refused.reference);
    expect(sent.emails[0].text).toContain("Réservation indisponible");
    const own = await book(night);
    await cancelBooking(own.id, { reason: "customerRequest", note: null }, new Date(), "Agence");
    expect(sent.emails).toHaveLength(1);
  });

  it("send nothing for a link never clicked, nor once accepted, nor by day (D32)", async () => {
    const guest = await book(night, await asGuest());
    await expireStaleBookings(new Date(Date.now() + 21 * 60_000));
    expect((await row(guest.id)).status).toBe("CANCELLED");
    const accepted = await book(night);
    await approveNightBooking(accepted.id, new Date());
    await cancelBooking(accepted.id, { reason: "other", note: null }, new Date(), "Agence");
    const byDay = await book(day);
    await cancelBooking(byDay.id, { reason: "other", note: null }, new Date(), "Agence");
    expect(sent.emails).toEqual([]);
  });

  it("tell the customer that staff decides, then that it is accepted", async () => {
    const seller = await getLegalInfo();
    const waiting = await book(night);
    const received = bookingReceivedEmail("a@example.test", "fr", "Ana", waiting, seller);
    expect(received.text).toContain("entre 19 h et 7 h");
    expect(received.text).not.toContain("par le lien reçu");
    car = await makeVehicle();
    const guest = await book(night, await asGuest());
    const both = bookingReceivedEmail("a@example.test", "fr", "Ana", guest, seller);
    expect(both.text).toContain("par le lien reçu");
    expect(both.text).toContain("entre 19 h et 7 h");
    const accepted = nightBookingApprovedEmail("a@example.test", "fr", "Ana", waiting);
    expect(accepted.text).toContain(waiting.reference);
    expect(accepted.text).toContain("20:00");
  });
});
