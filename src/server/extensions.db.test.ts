import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { createBooking } from "./bookings";
import { decideExtension, requestExtension } from "./extensions";

// A customer's extension is accepted on its own only within the online limits (audit 2026-12-16,
// securite-2): beyond them, staff answers the request and the car is not held meanwhile.

const terms = () => ({ termsVersion: TERMS.version, termsAcceptedAt: new Date() });
const MAX = RENTAL_POLICY.maxOnlineRentalDays;

let customer: { id: string };
let car: Awaited<ReturnType<typeof makeVehicle>>;

async function book(start: Date, end: Date, byAgency = false) {
  const result = await createBooking(
    customer.id,
    car.id,
    { start, end },
    summaryTotal(car, { start, end }),
    byAgency ? { ...terms(), createdByStaffName: "Agence" } : terms(),
    "fr",
    new Date(),
  );
  if (!result.ok) throw new Error(result.error);
  return result.booking;
}

const extension = (bookingId: string) =>
  prisma.bookingExtension.findFirstOrThrow({ where: { bookingId } });
const endOf = async (bookingId: string) =>
  (await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })).endAt;

beforeEach(async () => {
  await resetDatabase();
  customer = await makeCustomer();
  car = await makeVehicle();
});

afterAll(() => prisma.$disconnect());

describe("requestExtension within the online limits", () => {
  it("accepts at once while the whole rental stays within the longest online rental", async () => {
    const booking = await book(inDays(10), inDays(13));
    expect(await requestExtension(customer.id, booking.id, inDays(10 + MAX), new Date())).toEqual({
      ok: true,
      approved: true,
    });
    expect((await extension(booking.id)).status).toBe("APPROVED");
    expect(await endOf(booking.id)).toEqual(inDays(10 + MAX));
  });

  it("leaves a longer rental to staff, without moving the return", async () => {
    const booking = await book(inDays(10), inDays(13));
    expect(
      await requestExtension(customer.id, booking.id, inDays(10 + MAX + 1), new Date()),
    ).toEqual({ ok: true });
    expect((await extension(booking.id)).status).toBe("REQUESTED");
    expect(await endOf(booking.id)).toEqual(inDays(13));
    // One request at a time: the next one waits for staff.
    expect(await requestExtension(customer.id, booking.id, inDays(14), new Date())).toEqual({
      ok: false,
      error: "extensionPending",
    });
  });

  it("leaves to staff a booking the agency took beyond the online length", async () => {
    const booking = await book(inDays(10), inDays(10 + MAX + 5), true);
    expect(
      await requestExtension(customer.id, booking.id, inDays(10 + MAX + 6), new Date()),
    ).toEqual({ ok: true });
    expect((await extension(booking.id)).status).toBe("REQUESTED");
    expect(await endOf(booking.id)).toEqual(inDays(10 + MAX + 5));
  });
});

describe("extension against the car's other bookings", () => {
  async function bookFor(userId: string, start: Date, end: Date) {
    const result = await createBooking(
      userId,
      car.id,
      { start, end },
      summaryTotal(car, { start, end }),
      terms(),
      "fr",
      new Date(),
    );
    if (!result.ok) throw new Error(result.error);
    return result.booking;
  }

  it("refuses at once days another customer booked", async () => {
    const booking = await book(inDays(10), inDays(13));
    const other = await makeCustomer();
    await bookFor(other.id, inDays(14), inDays(16));
    expect(await requestExtension(customer.id, booking.id, inDays(15), new Date())).toEqual({
      ok: false,
      error: "extensionUnavailable",
    });
    expect(await prisma.bookingExtension.count()).toBe(0);
    // Up to the next booking is fine (back to back).
    expect(await requestExtension(customer.id, booking.id, inDays(14), new Date())).toEqual({
      ok: true,
      approved: true,
    });
  });

  it("Booking_no_overlap refuses a request approved after the days were booked meanwhile", async () => {
    const booking = await book(inDays(10), inDays(13));
    const newEnd = inDays(10 + MAX + 1); // beyond the online length: waits for staff
    expect(await requestExtension(customer.id, booking.id, newEnd, new Date())).toEqual({
      ok: true,
    });
    const request = await extension(booking.id);
    // Meanwhile, someone books the days asked for (a request does not hold the car).
    const other = await makeCustomer();
    await bookFor(other.id, inDays(14), inDays(15));
    expect(await decideExtension(request.id, true, "Staff", new Date())).toEqual({
      ok: false,
      error: "extensionUnavailable",
    });
    expect(await endOf(booking.id)).toEqual(inDays(13));
    expect((await extension(booking.id)).status).toBe("REQUESTED");
    // Staff then refuses it: the return stays where it was.
    expect(await decideExtension(request.id, false, "Staff", new Date())).toMatchObject({
      ok: true,
    });
    expect((await extension(booking.id)).status).toBe("REJECTED");
    expect(await endOf(booking.id)).toEqual(inDays(13));
  });

  it("staff approves a free request at the price the customer saw", async () => {
    const booking = await book(inDays(10), inDays(13));
    const newEnd = inDays(10 + MAX + 1);
    await requestExtension(customer.id, booking.id, newEnd, new Date());
    const request = await extension(booking.id);
    expect(await decideExtension(request.id, true, "Staff", new Date())).toMatchObject({
      ok: true,
    });
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.endAt).toEqual(newEnd);
    expect(after.totalCents).toBe(request.totalCents);
    // Decided once: a second click finds nothing to decide.
    expect(await decideExtension(request.id, true, "Staff", new Date())).toEqual({
      ok: false,
      error: "statusChanged",
    });
  });

  it("never extends someone else's booking", async () => {
    const booking = await book(inDays(10), inDays(13));
    const other = await makeCustomer();
    expect(await requestExtension(other.id, booking.id, inDays(14), new Date())).toEqual({
      ok: false,
      error: "extensionClosed",
    });
    expect(await endOf(booking.id)).toEqual(inDays(13));
  });
});
