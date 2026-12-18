import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { agencyYear, formatInvoiceNumber, parseInvoiceContent } from "@/lib/invoice";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { correctInvoice, settleBalance } from "./booking-changes";
import { cancelBooking, createBooking, recordCounterPayment } from "./bookings";
import { extendByStaff, recordExtensionPayment, requestExtension } from "./extensions";

// Invoices of a booking whose price moves after payment (D36, D50) or which is extended once
// invoiced: never billed twice, never "paid" for money not taken.

type Car = Awaited<ReturnType<typeof makeVehicle>>;

const terms = () => ({ termsVersion: TERMS.version, termsAcceptedAt: new Date() });
let staff: { method: "CARD"; recordedById: string; recordedByName: string };

let customer: { id: string };
let car: Car;

async function paidBooking(start = inDays(10), end = inDays(13)) {
  const result = await createBooking(
    customer.id,
    car.id,
    { start, end },
    summaryTotal(car, { start, end }),
    terms(),
    "fr",
    new Date(),
  );
  if (!result.ok) throw new Error(result.error);
  const paid = await recordCounterPayment(result.booking.id, staff, new Date());
  if (!paid.ok) throw new Error(paid.error);
  return result.booking;
}

/** The booking's invoices still in force (not cancelled by a credit note). */
function currentInvoices(bookingId: string) {
  return prisma.invoice.findMany({ where: { bookingId, kind: "INVOICE", voidedAt: null } });
}

beforeEach(async () => {
  await resetDatabase();
  customer = await makeCustomer();
  car = await makeVehicle();
  const clerk = await makeCustomer();
  staff = { method: "CARD", recordedById: clerk.id, recordedByName: "Staff" };
});

afterAll(() => prisma.$disconnect());

describe("extension billed apart, then the rental invoice corrected", () => {
  it("never bills the added days twice", async () => {
    const booking = await paidBooking();
    expect(await extendByStaff(booking.id, inDays(15), "Staff", new Date())).toEqual({ ok: true });
    const ext = await prisma.bookingExtension.findFirstOrThrow({
      where: { bookingId: booking.id },
    });
    expect(ext.billedSeparately).toBe(true);
    expect((await recordExtensionPayment(ext.id, staff, new Date())).ok).toBe(true);

    const corrected = await correctInvoice(booking.id, new Date());
    expect(corrected).not.toBeNull();
    const main = parseInvoiceContent(corrected!.invoice.content);
    expect(corrected!.invoice.totalCents).toBe(3 * car.dailyRateCents);
    expect(main.booking.endAt).toBe(inDays(13).toISOString());
    expect(main.lines[0].quantity).toBe(3);
    // Paid in full: the rental payment covers the rental's own invoice.
    expect(main.payment).not.toBeNull();

    const invoices = await currentInvoices(booking.id);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(invoices.reduce((sum, i) => sum + i.totalCents, 0)).toBe(after.totalCents);
    // Nothing left to collect on the rental.
    expect(await settleBalance(booking.id, staff, new Date(), 0)).toEqual({
      ok: false,
      error: "paymentNotDue",
    });
  });

  it("does not bill a package (D54) again on the extension invoice", async () => {
    const booking = await paidBooking();
    await prisma.bookingOption.create({
      data: { bookingId: booking.id, name: "Nettoyage", dailyRateCents: 3000, unit: "RENTAL" },
    });
    expect(await extendByStaff(booking.id, inDays(15), "Staff", new Date())).toEqual({ ok: true });
    const ext = await prisma.bookingExtension.findFirstOrThrow({
      where: { bookingId: booking.id },
    });
    expect((await recordExtensionPayment(ext.id, staff, new Date())).ok).toBe(true);
    const invoice = await prisma.invoice.findUniqueOrThrow({ where: { extensionId: ext.id } });
    const content = parseInvoiceContent(invoice.content);
    expect(content.lines.some((l) => l.kind === "OPTION")).toBe(false);
    expect(content.lines[0]).toMatchObject({ kind: "RENTAL", quantity: 2, totalCents: 8000 });
  });
});

describe("balance after a price change (settleBalance)", () => {
  it("issues the corrected invoice unpaid, then paid once the balance is taken", async () => {
    const booking = await paidBooking();
    // The return moved two days later once paid (D50): 2 more days to pay.
    await prisma.booking.update({
      where: { id: booking.id },
      data: { endAt: inDays(15), totalCents: 5 * car.dailyRateCents },
    });
    const corrected = await correctInvoice(booking.id, new Date());
    expect(parseInvoiceContent(corrected!.invoice.content).payment).toBeNull();

    // The page showed another balance (price changed meanwhile): refused, nothing recorded.
    expect(await settleBalance(booking.id, staff, new Date(), car.dailyRateCents)).toEqual({
      ok: false,
      error: "balanceChanged",
    });
    const settled = await settleBalance(booking.id, staff, new Date(), 2 * car.dailyRateCents);
    expect(settled).toMatchObject({ ok: true, amountCents: 2 * car.dailyRateCents });
    expect(settled.ok && settled.invoiceReissued).toBe(true);
    const [invoice] = await currentInvoices(booking.id);
    expect(invoice.totalCents).toBe(5 * car.dailyRateCents);
    expect(parseInvoiceContent(invoice.content).payment).not.toBeNull();
    const payments = await prisma.payment.findMany({ where: { bookingId: booking.id } });
    expect(payments.reduce((sum, p) => sum + p.amountCents, 0)).toBe(5 * car.dailyRateCents);
    // A double click finds nothing left.
    expect(await settleBalance(booking.id, staff, new Date(), 0)).toEqual({
      ok: false,
      error: "paymentNotDue",
    });
  });

  it("records a refund as a negative payment when the price went down", async () => {
    const booking = await paidBooking();
    await prisma.booking.update({
      where: { id: booking.id },
      data: { endAt: inDays(12), totalCents: 2 * car.dailyRateCents },
    });
    const corrected = await correctInvoice(booking.id, new Date());
    expect(parseInvoiceContent(corrected!.invoice.content).payment).not.toBeNull();
    const settled = await settleBalance(booking.id, staff, new Date(), -car.dailyRateCents);
    expect(settled).toMatchObject({
      ok: true,
      amountCents: -car.dailyRateCents,
      invoiceReissued: false,
    });
  });

  it("is refused before the booking is paid", async () => {
    const start = inDays(10);
    const end = inDays(13);
    const result = await createBooking(
      customer.id,
      car.id,
      { start, end },
      summaryTotal(car, { start, end }),
      terms(),
      "fr",
      new Date(),
    );
    if (!result.ok) throw new Error(result.error);
    expect(await settleBalance(result.booking.id, staff, new Date(), 0)).toEqual({
      ok: false,
      error: "paymentNotDue",
    });
  });
});

describe("extensions", () => {
  it("staff regularises a late return with an end already past", async () => {
    const booking = await paidBooking();
    // Planned back yesterday; the car came back an hour ago.
    await prisma.booking.update({
      where: { id: booking.id },
      data: { startAt: inDays(-4), endAt: inDays(-1) },
    });
    const backAt = new Date(Date.now() - 3_600_000);
    expect(await extendByStaff(booking.id, backAt, "Staff", new Date())).toEqual({ ok: true });
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.endAt).toEqual(backAt);
  });

  it("a customer cannot extend a courtesy car billed to the partner (D34)", async () => {
    await prisma.servicePartner.create({
      data: { companyName: "Partenaire", billingEmail: "sav@example.com", dailyRateCents: 3200 },
    });
    const loan = await createBooking(
      customer.id,
      car.id,
      { start: inDays(1), end: inDays(4) },
      3 * 3200, // 3 days at the partner rate
      {
        ...terms(),
        createdByStaffName: "Agence",
        partner: { orderNumber: "BC-1", plate: "AB-123-CD", repairOrder: "OR-1" },
      },
      "fr",
      new Date(),
    );
    if (!loan.ok) throw new Error(loan.error);
    expect(await requestExtension(customer.id, loan.booking.id, inDays(20), new Date())).toEqual({
      ok: false,
      error: "extensionClosed",
    });
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: loan.booking.id } });
    expect(after.endAt).toEqual(inDays(4));
  });
});

describe("one gapless series: invoices and credit notes", () => {
  const n = (k: number) => formatInvoiceNumber(agencyYear(new Date()), k);

  it("numbers the credit note and the corrected invoice after the first one", async () => {
    const booking = await paidBooking();
    const [first] = await currentInvoices(booking.id);
    expect(first.number).toBe(n(1));

    await prisma.booking.update({
      where: { id: booking.id },
      data: { endAt: inDays(14), totalCents: 4 * car.dailyRateCents },
    });
    const corrected = await correctInvoice(booking.id, new Date());
    expect(corrected!.creditNote.number).toBe(n(2));
    expect(corrected!.invoice.number).toBe(n(3));

    // The credit note cancels the first invoice in full, which stays as issued.
    expect(corrected!.creditNote).toMatchObject({
      kind: "CREDIT_NOTE",
      creditedInvoiceId: first.id,
      totalCents: -first.totalCents,
    });
    const voided = await prisma.invoice.findUniqueOrThrow({ where: { id: first.id } });
    expect(voided.voidedAt).not.toBeNull();
    expect(voided.content).toEqual(first.content);

    // "The invoice" is the one in force only.
    const current = await currentInvoices(booking.id);
    expect(current.map((i) => i.number)).toEqual([n(3)]);
    expect(current[0].totalCents).toBe(4 * car.dailyRateCents);

    // The next booking goes on with the same series.
    const next = await paidBooking(inDays(20), inDays(22));
    expect((await currentInvoices(next.id))[0].number).toBe(n(4));
  });

  it("cancelling a paid booking credits its invoice and its extension's", async () => {
    const booking = await paidBooking();
    expect(await extendByStaff(booking.id, inDays(15), "Staff", new Date())).toEqual({ ok: true });
    const ext = await prisma.bookingExtension.findFirstOrThrow({
      where: { bookingId: booking.id },
    });
    expect((await recordExtensionPayment(ext.id, staff, new Date())).ok).toBe(true);

    const cancelled = await cancelBooking(booking.id, { reason: "noShow", note: null }, new Date());
    expect(cancelled.ok).toBe(true);
    const all = await prisma.invoice.findMany({
      where: { bookingId: booking.id },
      orderBy: { number: "asc" },
    });
    expect(all.map((i) => [i.number, i.kind])).toEqual([
      [n(1), "INVOICE"],
      [n(2), "INVOICE"],
      [n(3), "CREDIT_NOTE"],
      [n(4), "CREDIT_NOTE"],
    ]);
    expect(all.reduce((sum, i) => sum + i.totalCents, 0)).toBe(0);
    expect(await currentInvoices(booking.id)).toEqual([]);
    // Cancelling again issues nothing more.
    expect((await cancelBooking(booking.id, { reason: "noShow", note: null }, new Date())).ok).toBe(
      false,
    );
    expect(await prisma.invoice.count({ where: { bookingId: booking.id } })).toBe(4);
  });

  it("never gives one number twice when two payments are taken at once", async () => {
    const other = await makeVehicle();
    const make = async (target: Car) => {
      const [start, end] = [inDays(10), inDays(12)];
      const result = await createBooking(
        customer.id,
        target.id,
        { start, end },
        summaryTotal(target, { start, end }),
        terms(),
        "fr",
        new Date(),
      );
      if (!result.ok) throw new Error(result.error);
      return result.booking.id;
    };
    const ids = [await make(car), await make(other)];
    const results = await Promise.all(ids.map((id) => recordCounterPayment(id, staff, new Date())));
    expect(results.every((r) => r.ok)).toBe(true);
    const numbers = (await prisma.invoice.findMany({ select: { number: true } }))
      .map((i) => i.number)
      .sort();
    expect(numbers).toEqual([n(1), n(2)]);
  });

  it("a double click on the payment issues one invoice", async () => {
    const start = inDays(10);
    const end = inDays(12);
    const result = await createBooking(
      customer.id,
      car.id,
      { start, end },
      summaryTotal(car, { start, end }),
      terms(),
      "fr",
      new Date(),
    );
    if (!result.ok) throw new Error(result.error);
    const both = await Promise.all([
      recordCounterPayment(result.booking.id, staff, new Date()),
      recordCounterPayment(result.booking.id, staff, new Date()),
    ]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.invoice.count()).toBe(1);
    expect(await prisma.payment.count()).toBe(1);
  });
});
