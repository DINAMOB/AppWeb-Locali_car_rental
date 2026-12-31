import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseAmendmentContent } from "@/lib/contract-amendment";
import type { InspectionInput } from "@/lib/fleet-care";
import { parseInvoiceContent } from "@/lib/invoice";
import { prisma } from "@/lib/prisma";
import { rentalDays } from "@/lib/rental-search";
import { ORDER_NUMBER_FIELD, PLATE_FIELD, REPAIR_ORDER_FIELD } from "@/lib/service-partner";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase } from "@/test/db";
import { getVehicleCalendar } from "./appointments";
import { getRentalDashboard } from "./dashboard";
import {
  isVehicleFree,
  listAllVehicles,
  listBookableVehicles,
  listPaperVehicles,
} from "./vehicles";
import { createBooking, expireStaleBookings } from "./bookings";
import { rescheduleBooking } from "./booking-changes";
import { extendByStaff } from "./extensions";
import { recordInspection } from "./fleet-care";
import { getCustomerInvoice, listBookingInvoices } from "./invoices";
import { confirmPartnerOrder, isPartnerOrderPending, listSavBookings, savStage } from "./sav";

// After-sales courtesy cars (D34, D40, D42): the order form that confirms the loan, the database
// rule behind it, the reception that sets the end and price of an open loan and invoices the
// partner, once.

const documents = vi.hoisted(() => ({
  sendPartnerInvoice: vi.fn(),
  sendSignLink: vi.fn(),
  signForAgency: vi.fn(),
}));
vi.mock("./booking-documents", () => documents);
vi.mock("@/server/auth", () => ({ requireAdmin: async () => ({ user: staff }) }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
const { confirmPartnerOrderAction } = await import("@/app/[locale]/admin/sav/actions");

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
    expect(await confirmPartnerOrder(staff, loan.id, order, new Date())).toBe("confirmed");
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
    expect(await confirmPartnerOrder(staff, loan.id, again, new Date())).toBe("notPending");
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
    expect(await confirmPartnerOrder(staff, booked.booking.id, order, new Date())).toBe(
      "notPending",
    );
  });

  it("an open loan waiting for its form outlives its pick-up time, then is confirmed", async () => {
    const loan = await lend({ orderNumber: null, plate: null });
    await prisma.booking.update({
      where: { id: loan.id },
      data: { startAt: new Date(Date.now() - 3 * HOUR) },
    });
    expect(await expireStaleBookings(new Date())).toBe(0);
    const order = { orderNumber: "BC-7", plate: "AB-123-CD", repairOrder: "OR-7" };
    expect(await confirmPartnerOrder(staff, loan.id, order, new Date())).toBe("confirmed");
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

describe("return date removed from a dated loan (D77)", () => {
  const ORDER = { orderNumber: "BC-5", plate: "AB-123-CD" };
  const forget = (loan: { id: string; startAt: Date }) =>
    rescheduleBooking(loan.id, { start: loan.startAt, end: null }, staff, new Date());

  it("writes an amendment, holds the car for good, then is priced at its reception", async () => {
    const loan = await lend(ORDER, inDays(4));
    await recordInspection(staff, loan.id, "PICKUP", report(), []);
    expect(await forget(loan)).toMatchObject({ ok: true, totalCents: 0 });
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: loan.id } })).toMatchObject({
      status: "CONFIRMED",
      endAt: null,
      holdUntil: null,
      totalCents: 0,
    });
    const amendment = await prisma.contractAmendment.findFirstOrThrow({
      where: { contract: { bookingId: loan.id } },
    });
    expect(parseAmendmentContent(amendment.content)?.schedule).toMatchObject({ endAt: null });
    expect(await isVehicleFree(car.id, { start: inDays(10), end: inDays(12) })).toBe(false);
    expect(await forget(loan)).toEqual({ ok: false, error: "rescheduleSame" });

    expect(await recordInspection(staff, loan.id, "RETURN", report(), [])).toEqual({
      ok: true,
      partnerInvoiced: true,
    });
    const invoice = await prisma.invoice.findFirstOrThrow({ where: { bookingId: loan.id } });
    expect(invoice.totalCents).toBe(PARTNER_RATE);
  });

  it("works on a loan already extended, dated again or priced once at its reception (D80)", async () => {
    const loan = await lend(ORDER, inDays(4));
    await recordInspection(staff, loan.id, "PICKUP", report(), []);
    expect(await extendByStaff(loan.id, inDays(6), staff.name, new Date())).toEqual({ ok: true });
    expect(await forget(loan)).toMatchObject({ ok: true, totalCents: 0 });
    const end = inDays(8);
    const dated = await rescheduleBooking(loan.id, { start: loan.startAt, end }, staff, new Date());
    const totalCents = rentalDays(loan.startAt, end) * PARTNER_RATE;
    expect(dated).toMatchObject({ ok: true, totalCents });
    expect((await forget(loan)).ok).toBe(true);
    await recordInspection(staff, loan.id, "RETURN", report(), []);
    const invoices = await prisma.invoice.findMany({ where: { bookingId: loan.id } });
    expect(invoices.map((i) => i.totalCents)).toEqual([PARTNER_RATE]);
  });

  it("holds the car until its next booking, and can get a date again", async () => {
    const loan = await lend({ orderNumber: null, plate: null }, inDays(4));
    const next = { start: inDays(10), end: inDays(12) };
    const booked = await createBooking(
      customer.id,
      car.id,
      next,
      2 * car.dailyRateCents,
      { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
      "fr",
      new Date(),
    );
    expect(booked.ok).toBe(true);
    expect((await forget(loan)).ok).toBe(true);
    const read = () => prisma.booking.findUniqueOrThrow({ where: { id: loan.id } });
    expect(await read()).toMatchObject({ status: "PENDING", endAt: null, holdUntil: next.start });
    const dated = { start: loan.startAt, end: inDays(3) };
    expect((await rescheduleBooking(loan.id, dated, staff, new Date())).ok).toBe(true);
    expect(await read()).toMatchObject({ endAt: dated.end, holdUntil: null });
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

describe("a courtesy car typed in from paper (D28, D40)", () => {
  const ORDER = { orderNumber: "BC-9", plate: "AB-123-CD", repairOrder: "OR-9" };
  const NO_ORDER = { orderNumber: null, plate: null, repairOrder: null };

  async function typeIn(start: Date, end: Date | null, partner: typeof ORDER | typeof NO_ORDER) {
    const nothingRead = { mileageKm: null, fuelEighths: null };
    const result = await createBooking(
      customer.id,
      car.id,
      { start, end },
      0,
      {
        termsVersion: TERMS.version,
        termsAcceptedAt: new Date(),
        createdByStaffName: "Agence",
        paper: {
          staffId: staff.id,
          readings: {
            pickup: { ...nothingRead, licenseChecked: true },
            dropoff: end && end <= new Date() ? nothingRead : null,
          },
        },
        partner,
      },
      "fr",
      new Date(),
    );
    if (!result.ok) throw new Error(result.error);
    return result.booking.id;
  }
  it("emails nothing to the partner when the order form comes after the return (D81)", async () => {
    const over = await typeIn(inDays(-5), inDays(-3), NO_ORDER);
    const form = new FormData();
    form.set(ORDER_NUMBER_FIELD, "BC-9");
    form.set(PLATE_FIELD, "AB-123-CD");
    form.set(REPAIR_ORDER_FIELD, "OR-9");
    expect(await confirmPartnerOrderAction(over, {}, form)).toEqual({ done: true });
    expect(await prisma.invoice.count({ where: { bookingId: over } })).toBe(1);
    expect(documents.sendPartnerInvoice).not.toHaveBeenCalled();
    expect(documents.sendSignLink).not.toHaveBeenCalled();
  });

  const row = (id: string) =>
    prisma.booking.findUniqueOrThrow({
      where: { id },
      select: {
        status: true,
        endAt: true,
        totalCents: true,
        invoices: { select: { totalCents: true } },
      },
    });

  it("already back without its order form: waits for it, then is invoiced once", async () => {
    const id = await typeIn(inDays(-5), inDays(-2), NO_ORDER);
    expect(await row(id)).toMatchObject({ status: "PENDING", invoices: [] });
    expect(await stageOf(id)).toBe("order");
    expect(await confirmPartnerOrder(staff, id, ORDER, new Date())).toBe("invoiced");
    expect(await row(id)).toMatchObject({
      status: "COMPLETED",
      invoices: [{ totalCents: 3 * PARTNER_RATE }],
    });
    expect(await confirmPartnerOrder(staff, id, ORDER, new Date())).toBe("notPending");
    expect((await row(id)).invoices).toHaveLength(1);
  });

  it("already back with its order form: closed and invoiced at once", async () => {
    const id = await typeIn(inDays(-5), inDays(-2), ORDER);
    expect(await row(id)).toMatchObject({
      status: "COMPLETED",
      invoices: [{ totalCents: 3 * PARTNER_RATE }],
    });
  });

  it("never shows the partner's invoice to the customer (D76)", async () => {
    const id = await typeIn(inDays(-5), inDays(-2), ORDER);
    const [invoice] = await listBookingInvoices(id); // staff
    expect(invoice).toBeDefined();
    expect(await listBookingInvoices(id, customer.id)).toEqual([]);
    expect(await getCustomerInvoice(customer.id, invoice.id)).toBeNull();
  });

  /** What each screen says of the only car: list, vehicle page, dashboard, new booking. */
  async function shownAsRented() {
    const now = new Date();
    const [[listed], calendar, { fleet }, bookable] = await Promise.all([
      listAllVehicles(),
      getVehicleCalendar(car.id, inDays(-1), inDays(1), now),
      getRentalDashboard(now),
      listBookableVehicles(null),
    ]);
    return [listed.bookings.length === 1, !!calendar.out, fleet.rented === 1, !bookable.length];
  }

  it("out without its order form: rented on every screen (D79)", async () => {
    await typeIn(inDays(-5), null, NO_ORDER);
    expect(await shownAsRented()).toEqual([true, true, true, true]);
  });

  it("under way, handover not recorded: rented on every screen, then free once over (D79)", async () => {
    const id = await typeIn(inDays(-5), inDays(1), ORDER);
    await prisma.inspection.deleteMany({ where: { bookingId: id } });
    expect(await shownAsRented()).toEqual([true, true, true, true]);
    await prisma.booking.update({ where: { id }, data: { endAt: inDays(-1) } });
    expect(await shownAsRented()).toEqual([false, false, false, false]);
  });

  it("out and late without its order form: never offered to someone else", async () => {
    const id = await typeIn(inDays(-5), inDays(1), NO_ORDER);
    await prisma.booking.update({ where: { id }, data: { endAt: inDays(-1) } });
    const next = { start: inDays(1), end: inDays(3) };
    expect(await isVehicleFree(car.id, next)).toBe(false);
    expect(await listPaperVehicles()).toEqual([]);
  });

  it.each([
    ["late", 1],
    ["without an end", null],
  ])("comes back before its order form (%s), then is invoiced", async (_, days) => {
    const id = await typeIn(inDays(-5), days === null ? null : inDays(days), NO_ORDER);
    if (days) await prisma.booking.update({ where: { id }, data: { endAt: inDays(-1) } });
    const back = await recordInspection(staff, id, "RETURN", report(), []);
    expect(back).toEqual({ ok: true, partnerInvoiced: false });
    const waiting = await row(id);
    expect(waiting).toMatchObject({ status: "PENDING", invoices: [] });
    expect(waiting.endAt!.getTime()).toBeLessThanOrEqual(Date.now());
    expect(await isVehicleFree(car.id, { start: inDays(1), end: inDays(3) })).toBe(true);
    expect(await confirmPartnerOrder(staff, id, ORDER, new Date())).toBe("invoiced");
    const closed = await row(id);
    expect(closed.status).toBe("COMPLETED");
    expect(closed.invoices).toEqual([{ totalCents: closed.totalCents }]);
    expect(closed.totalCents).toBeGreaterThan(0);
  });
});
