import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { InspectionInput } from "@/lib/fleet-care";
import { parseInvoiceContent } from "@/lib/invoice";
import { prisma } from "@/lib/prisma";
import { rentalDays } from "@/lib/rental-search";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase } from "@/test/db";
import { createBooking, expireStaleBookings } from "./bookings";
import { extendByStaff } from "./extensions";
import { recordInspection } from "./fleet-care";
import { confirmPartnerOrder, isPartnerOrderPending, listSavBookings, savStage } from "./sav";

// After-sales courtesy cars (D34, D40, D42): the order form that confirms the loan, the database
// rule behind it, the reception that sets the end and price of an open loan and invoices the
// partner, once.

const PARTNER_RATE = 3200;
const HOUR = 3_600_000;

let customer: { id: string };
let car: Awaited<ReturnType<typeof makeVehicle>>;
let staff: { id: string; name: string };

const staffTerms = (
  orderNumber: string | null,
  plate: string | null,
  repairOrder: string | null = null,
) => ({
  termsVersion: TERMS.version,
  termsAcceptedAt: new Date(),
  createdByStaffName: "Agence",
  partner: { orderNumber, plate, repairOrder },
});

/** A courtesy car lent from just now, without an end unless one is given. */
async function lend(
  order: { orderNumber: string | null; plate: string | null; repairOrder?: string | null },
  end: Date | null = null,
) {
  const start = new Date(Date.now() + 5 * 60_000);
  const expected = end === null ? 0 : rentalDays(start, end) * PARTNER_RATE;
  const result = await createBooking(
    customer.id,
    car.id,
    { start, end },
    expected,
    staffTerms(
      order.orderNumber,
      order.plate,
      order.repairOrder === undefined ? order.orderNumber && "OR-1" : order.repairOrder,
    ),
    "fr",
    new Date(),
  );
  if (!result.ok) throw new Error(result.error);
  return result.booking;
}

const report = (over: Partial<InspectionInput> = {}): InspectionInput => ({
  mileageKm: 10_000,
  fuelEighths: 8,
  licenseChecked: true,
  pickupMileageWrong: false,
  repriceEarly: false,
  afterReturn: null,
  ...over,
});

const stageOf = async (bookingId: string) => {
  const row = (await listSavBookings(new Date())).find((b) => b.id === bookingId);
  return row && savStage(row);
};

beforeEach(async () => {
  await resetDatabase();
  customer = await makeCustomer();
  await prisma.user.update({ where: { id: customer.id }, data: { licenseVerifiedAt: new Date() } });
  car = await makeVehicle();
  staff = await prisma.user.create({
    data: { name: "Staff", email: "staff@example.test", role: "ADMIN" },
    select: { id: true, name: true },
  });
  await prisma.servicePartner.create({
    data: {
      companyName: "Garage Partenaire",
      billingEmail: "sav@example.com",
      dailyRateCents: PARTNER_RATE,
    },
  });
});

afterAll(() => prisma.$disconnect());

describe("order form (confirmPartnerOrder, D40)", () => {
  it("confirms a loan waiting for its order form, once", async () => {
    const loan = await lend({ orderNumber: null, plate: null });
    expect(loan.status).toBe("PENDING");
    expect(await isPartnerOrderPending(loan.id)).toBe(true);
    expect(await stageOf(loan.id)).toBe("order");

    const order = { orderNumber: "BC-42", plate: "AB-123-CD", repairOrder: "OR-7" };
    expect(await confirmPartnerOrder(staff, loan.id, order)).toBe("confirmed");
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: loan.id } });
    expect(row).toMatchObject({
      status: "CONFIRMED",
      serviceOrderNumber: "BC-42",
      partnerVehiclePlate: "AB-123-CD",
      partnerRepairOrder: "OR-7",
    });
    expect(await stageOf(loan.id)).toBe("ready");
    expect(
      await prisma.auditLog.count({ where: { targetId: loan.id, action: "booking.partnerOrder" } }),
    ).toBe(1);

    // Confirmed: the number printed on its documents never changes.
    const again = { orderNumber: "BC-99", plate: "ZZ-999-ZZ", repairOrder: "OR-9" };
    expect(await confirmPartnerOrder(staff, loan.id, again)).toBe("notPending");
    expect(
      (await prisma.booking.findUniqueOrThrow({ where: { id: loan.id } })).serviceOrderNumber,
    ).toBe("BC-42");
  });

  it("waits for the repair-order number too", async () => {
    const loan = await lend({ orderNumber: "BC-3", plate: "AB-123-CD", repairOrder: null });
    expect(loan.status).toBe("PENDING");
    expect(await isPartnerOrderPending(loan.id)).toBe(true);
  });

  it("never confirms an ordinary booking", async () => {
    const start = inDays(10);
    const end = inDays(12);
    const booked = await createBooking(
      customer.id,
      car.id,
      { start, end },
      2 * car.dailyRateCents,
      { termsVersion: TERMS.version, termsAcceptedAt: new Date(), expiresAt: inDays(1) },
      "fr",
      new Date(),
    );
    if (!booked.ok) throw new Error(booked.error);
    expect(booked.booking.status).toBe("PENDING");
    const order = { orderNumber: "BC-1", plate: "AB-123-CD", repairOrder: "OR-1" };
    expect(await confirmPartnerOrder(staff, booked.booking.id, order)).toBe("notPending");
  });

  it("an open loan waiting for its form outlives its pick-up time, then is confirmed", async () => {
    const loan = await lend({ orderNumber: null, plate: null });
    await prisma.booking.update({
      where: { id: loan.id },
      data: { startAt: new Date(Date.now() - 3 * HOUR) },
    });
    expect(await expireStaleBookings(new Date())).toBe(0);
    const order = { orderNumber: "BC-7", plate: "AB-123-CD", repairOrder: "OR-7" };
    expect(await confirmPartnerOrder(staff, loan.id, order)).toBe("confirmed");
  });
});

describe("Booking_partner_has_order_number", () => {
  it("lets a loan without its number wait or be cancelled, never be confirmed", async () => {
    const loan = await lend({ orderNumber: null, plate: null });
    await expect(
      prisma.booking.update({ where: { id: loan.id }, data: { status: "CONFIRMED" } }),
    ).rejects.toThrow(/Booking_partner_has_order_number/);
    await expect(
      prisma.booking.update({ where: { id: loan.id }, data: { status: "CANCELLED" } }),
    ).resolves.toMatchObject({ status: "CANCELLED" });
  });

  it("forbids removing the number of a confirmed loan", async () => {
    const loan = await lend({ orderNumber: "BC-1", plate: "AB-123-CD" });
    expect(loan.status).toBe("CONFIRMED");
    await expect(
      prisma.booking.update({ where: { id: loan.id }, data: { serviceOrderNumber: null } }),
    ).rejects.toThrow(/Booking_partner_has_order_number/);
  });
});

describe("reception of a loan without an end (D42)", () => {
  it("sets the end and the price on the real days, and invoices the partner once", async () => {
    const loan = await lend({ orderNumber: "BC-1", plate: "AB-123-CD", repairOrder: "OR-1" });
    expect(loan.endAt).toBeNull();
    // An open loan is never extended: its end is its reception.
    expect(await extendByStaff(loan.id, inDays(5), "Staff", new Date())).toEqual({
      ok: false,
      error: "extensionClosed",
    });

    expect(await recordInspection(staff, loan.id, "PICKUP", report(), [])).toMatchObject({
      ok: true,
    });
    expect(await stageOf(loan.id)).toBe("out");
    expect(await prisma.invoice.count({ where: { bookingId: loan.id } })).toBe(0);

    // The car went out 50 hours ago: 3 started days.
    const outAt = new Date(Date.now() - 50 * HOUR);
    await prisma.booking.update({ where: { id: loan.id }, data: { startAt: outAt } });
    await prisma.inspection.updateMany({
      where: { bookingId: loan.id, kind: "PICKUP" },
      data: { createdAt: outAt },
    });

    const before = Date.now();
    const received = await recordInspection(
      staff,
      loan.id,
      "RETURN",
      report({ mileageKm: 10_300 }),
      [],
    );
    expect(received).toEqual({ ok: true, partnerInvoiced: true });

    const row = await prisma.booking.findUniqueOrThrow({ where: { id: loan.id } });
    expect(row.status).toBe("COMPLETED");
    expect(row.holdUntil).toBeNull();
    expect(row.endAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(row.totalCents).toBe(3 * PARTNER_RATE);

    const invoices = await prisma.invoice.findMany({ where: { bookingId: loan.id } });
    expect(invoices).toHaveLength(1);
    const content = parseInvoiceContent(invoices[0].content);
    expect(invoices[0].totalCents).toBe(3 * PARTNER_RATE);
    expect(content.buyer.name).toBe("Garage Partenaire");
    expect(content.order).toMatchObject({
      number: "BC-1",
      plate: "AB-123-CD",
      repairOrder: "OR-1",
    });
    expect(await stageOf(loan.id)).toBe("invoiced");

    // A double submit invoices nothing more.
    expect(await recordInspection(staff, loan.id, "RETURN", report(), [])).toEqual({
      ok: false,
      error: "alreadyDone",
    });
    expect(await prisma.invoice.count({ where: { bookingId: loan.id } })).toBe(1);
  });

  it("frees the car for the next customer once received", async () => {
    const loan = await lend({ orderNumber: "BC-1", plate: "AB-123-CD" });
    await recordInspection(staff, loan.id, "PICKUP", report(), []);
    const start = inDays(10);
    const end = inDays(12);
    const book = () =>
      createBooking(
        customer.id,
        car.id,
        { start, end },
        2 * car.dailyRateCents,
        { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
        "fr",
        new Date(),
      );
    // Held for good while out (no end, nothing after it).
    expect(await book()).toEqual({ ok: false, error: "unavailable" });
    await recordInspection(staff, loan.id, "RETURN", report({ mileageKm: 10_100 }), []);
    expect((await book()).ok).toBe(true);
  });

  it("is refused while the partner's details are missing, without closing the loan", async () => {
    const loan = await lend({ orderNumber: "BC-1", plate: "AB-123-CD" });
    await recordInspection(staff, loan.id, "PICKUP", report(), []);
    await prisma.servicePartner.deleteMany();
    expect(await recordInspection(staff, loan.id, "RETURN", report(), [])).toEqual({
      ok: false,
      error: "partnerMissing",
    });
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: loan.id } });
    expect(row).toMatchObject({ status: "CONFIRMED", endAt: null });
  });
});

describe("reception of a dated loan", () => {
  it("invoices the partner at the reception, never before", async () => {
    const loan = await lend({ orderNumber: "BC-2", plate: "AB-123-CD" }, inDays(4));
    expect(loan.status).toBe("CONFIRMED");
    // Keys handed over without any invoice (paid by the partner, D40).
    expect((await recordInspection(staff, loan.id, "PICKUP", report(), [])).ok).toBe(true);
    expect(await prisma.invoice.count({ where: { bookingId: loan.id } })).toBe(0);

    const received = await recordInspection(staff, loan.id, "RETURN", report(), []);
    expect(received).toEqual({ ok: true, partnerInvoiced: true });
    const invoice = await prisma.invoice.findFirstOrThrow({ where: { bookingId: loan.id } });
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: loan.id } });
    expect(invoice.totalCents).toBe(row.totalCents);
    expect(parseInvoiceContent(invoice.content).buyer.name).toBe("Garage Partenaire");
  });
});
