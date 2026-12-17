import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { parseInvoiceContent } from "@/lib/invoice";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { settleBalance } from "./booking-changes";
import { createBooking, recordCounterPayment } from "./bookings";
import {
  addBookingCharge,
  listChargeProposals,
  removeBookingCharge,
  saveReturnChargeSettings,
} from "./return-charges";

// Return fees (D59): proposed from the owner's scale, charged by staff, added to the balance and
// to the corrected invoice as their own lines.

type Car = Awaited<ReturnType<typeof makeVehicle>>;

let customer: { id: string };
let car: Car;
let staff: { method: "CARD"; recordedById: string; recordedByName: string };
const actor = () => ({ id: staff.recordedById, name: "Staff" });

/** A paid rental brought back two hours late with 3 eighths of fuel missing. */
async function returnedLate() {
  const [start, end] = [inDays(10), inDays(12)];
  const result = await createBooking(
    customer.id,
    car.id,
    { start, end },
    summaryTotal(car, { start, end }),
    { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
    "fr",
    new Date(),
  );
  if (!result.ok) throw new Error(result.error);
  const id = result.booking.id;
  const paid = await recordCounterPayment(id, staff, new Date());
  if (!paid.ok) throw new Error(paid.error);
  await prisma.inspection.create({
    data: { bookingId: id, kind: "PICKUP", mileageKm: 1000, fuelEighths: 8 },
  });
  await prisma.inspection.create({
    data: {
      bookingId: id,
      kind: "RETURN",
      mileageKm: 1200,
      fuelEighths: 5,
      createdAt: new Date(end.getTime() + 90 * 60_000),
    },
  });
  await prisma.booking.update({ where: { id }, data: { status: "COMPLETED" } });
  return result.booking;
}

const currentInvoice = (bookingId: string) =>
  prisma.invoice.findFirstOrThrow({
    where: { bookingId, kind: "INVOICE", extensionId: null, voidedAt: null },
  });

beforeEach(async () => {
  await resetDatabase();
  customer = await makeCustomer();
  car = await makeVehicle();
  const clerk = await makeCustomer();
  staff = { method: "CARD", recordedById: clerk.id, recordedByName: "Staff" };
});

afterAll(() => prisma.$disconnect());

describe("return fees", () => {
  it("proposes nothing while the scale is off", async () => {
    const booking = await returnedLate();
    expect(await listChargeProposals(booking.id)).toEqual([]);
  });

  it("charges the fees, invoices them apart, then takes them with the balance", async () => {
    await saveReturnChargeSettings(actor(), {
      lateReturnGraceMinutes: 30,
      lateReturnHourCents: 1000,
      fuelEighthCents: 800,
      fuelServiceFeeCents: 1500,
    });
    const booking = await returnedLate();
    const proposals = await listChargeProposals(booking.id);
    expect(proposals.map((p) => [p.kind, p.quantity, p.amountCents])).toEqual([
      ["LATE_RETURN", 2, 2000],
      ["FUEL", 3, 3900],
    ]);

    // Accepted as proposed; the fuel lowered with a reason (a changed amount needs one).
    expect(
      await addBookingCharge(
        actor(),
        booking.id,
        "LATE_RETURN",
        { amountCents: 2000, note: null },
        new Date(),
      ),
    ).toMatchObject({ ok: true });
    expect(
      await addBookingCharge(
        actor(),
        booking.id,
        "FUEL",
        { amountCents: 3000, note: null },
        new Date(),
      ),
    ).toEqual({ ok: false, error: "noteRequired" });
    expect(
      await addBookingCharge(
        actor(),
        booking.id,
        "FUEL",
        { amountCents: 3000, note: "Jauge entre deux traits" },
        new Date(),
      ),
    ).toMatchObject({ ok: true });
    expect(
      await addBookingCharge(
        actor(),
        booking.id,
        "FUEL",
        { amountCents: 3000, note: "Again" },
        new Date(),
      ),
    ).toEqual({ ok: false, error: "chargeExists" });

    // The corrected invoice shows them as their own lines, unpaid until the balance is taken.
    const rental = (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } }))
      .totalCents;
    const unpaid = parseInvoiceContent((await currentInvoice(booking.id)).content);
    expect(unpaid.totalCents).toBe(rental + 5000);
    expect(unpaid.lines.slice(-2).map((l) => [l.kind, l.totalCents, l.units])).toEqual([
      ["LATE_RETURN", 2000, 2],
      ["FUEL", 3000, 3],
    ]);
    expect(unpaid.payment).toBeNull();

    expect(await settleBalance(booking.id, staff, new Date(), 4000)).toEqual({
      ok: false,
      error: "balanceChanged",
    });
    expect(await settleBalance(booking.id, staff, new Date(), 5000)).toMatchObject({
      ok: true,
      amountCents: 5000,
      invoiceReissued: true,
    });
    const settled = parseInvoiceContent((await currentInvoice(booking.id)).content);
    expect(settled.totalCents).toBe(rental + 5000);
    expect(settled.payment).not.toBeNull();
    expect(await settleBalance(booking.id, staff, new Date(), 0)).toEqual({
      ok: false,
      error: "paymentNotDue",
    });

    // Withdrawn by mistake after payment: invoice corrected, the refund is the balance.
    expect(await removeBookingCharge(actor(), booking.id, "FUEL", new Date())).toEqual({
      ok: true,
    });
    expect((await currentInvoice(booking.id)).totalCents).toBe(rental + 2000);
    expect(await settleBalance(booking.id, staff, new Date(), -3000)).toMatchObject({
      ok: true,
      amountCents: -3000,
    });
    const audit = await prisma.auditLog.findMany({
      where: { targetId: booking.id, action: { startsWith: "booking.charge" } },
      select: { action: true },
    });
    expect(audit.map((a) => a.action).sort()).toEqual([
      "booking.chargeAdd",
      "booking.chargeAdd",
      "booking.chargeRemove",
    ]);
  });

  it("refuses a rental not back yet", async () => {
    const booking = await returnedLate();
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "CONFIRMED" } });
    expect(
      await addBookingCharge(
        actor(),
        booking.id,
        "FUEL",
        { amountCents: 1000, note: "x" },
        new Date(),
      ),
    ).toEqual({ ok: false, error: "chargeNotAllowed" });
  });
});
