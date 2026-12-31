// What the customer's booking page may announce as sent (D84): only what did leave, to them.
import { afterAll, beforeEach, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { inDays, makeVehicle, resetDatabase } from "@/test/db";
import { makeVerifiedCustomer, terms } from "@/test/rental";
import { getCustomerBookingProgress } from "./booking-progress";
import { createBooking } from "./bookings";

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

it("announces only emails accepted, sent to this customer, for their own booking", async () => {
  const { id: userId } = await makeVerifiedCustomer();
  const { email } = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const car = await makeVehicle();
  const booked = await createBooking(
    userId,
    car.id,
    { start: inDays(1), end: inDays(3) },
    2 * car.dailyRateCents,
    terms(),
    "fr",
    new Date(),
  );
  if (!booked.ok) throw new Error(booked.error);
  const bookingId = booked.booking.id;
  await prisma.emailLog.createMany({
    data: [
      { template: "bookingReceived", recipient: email, status: "SENT", bookingId },
      { template: "contractToSign", recipient: email, status: "FAILED", bookingId },
      { template: "customerInvoice", recipient: "copy@example.test", status: "SENT", bookingId },
    ],
  });
  const mine = await getCustomerBookingProgress(userId, email, bookingId);
  expect(Object.keys(mine.sent)).toEqual(["bookingReceived"]);
  expect(mine.invoiceId).toBeNull();

  const other = await makeVerifiedCustomer();
  expect((await getCustomerBookingProgress(other.id, email, bookingId)).sent).toEqual({});
});
