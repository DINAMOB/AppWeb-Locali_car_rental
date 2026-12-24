// Money: what is owed, paid and invoiced stays the same amount whatever the order of the steps,
// even when two of them meet. Through the Server Actions of the pages where they check something.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestExtensionAction } from "@/app/[locale]/account/bookings/[id]/actions";
import {
  approveNightBookingAction,
  cancelBookingAction,
  decideExtensionAction,
  recordExtensionPaymentAction,
  recordPaymentAction,
  rescheduleBookingAction,
  settleBalanceAction,
  withdrawExtensionAction,
} from "@/app/[locale]/admin/bookings/[id]/actions";
import { decideDiscountRequestAction } from "@/app/[locale]/admin/discounts/actions";
import { prisma } from "@/lib/prisma";
import { inDays, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import {
  byCard,
  datesForm,
  extensionForm,
  form,
  makeStaff,
  makeVerifiedCustomer,
  report,
  terms,
  together,
  type Car,
  type Staff,
} from "@/test/rental";
import { cancelBooking, createBooking, recordCounterPayment } from "./bookings";
import { applyAgencyOffer, findAgencyOffer, requestDiscount } from "./discount-requests";
import { recordOnlineExtensionPayment, requestExtension } from "./extensions";
import { recordInspection } from "./fleet-care";

const who = vi.hoisted(() => ({ user: {} as object, staff: {} as object }));
vi.mock("@/server/auth", () => ({
  requireUser: async () => ({ user: who.user }),
  requireAdmin: async () => ({ user: who.staff }),
}));
vi.mock("@/server/email", () => import("@/test/fake-email"));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ redirect: () => ({}) }));

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const RUNS = 12;
const card = () => form({ method: "CARD" });
let customer: { id: string };
let car: Car;
let staff: Staff;

const load = (id: string) =>
  prisma.booking.findUniqueOrThrow({
    where: { id },
    include: { payments: true, invoices: true, extensions: { orderBy: { createdAt: "asc" } } },
  });
const paidOn = async (id: string) =>
  (await load(id)).payments.reduce((sum, payment) => sum + payment.amountCents, 0);

async function book(start: Date, end: Date, more: object = {}, total?: number) {
  const expected = total ?? summaryTotal(car, { start, end });
  const order = { ...terms(), ...more };
  const period = { start, end };
  const result = await createBooking(
    customer.id,
    car.id,
    period,
    expected,
    order,
    "fr",
    new Date(),
  );
  if (!result.ok) throw new Error(result.error);
  return result.booking.id;
}
/** The payment form of the page, which shows the total read just before. */
const payAtCounter = async (id: string) =>
  recordPaymentAction(id, (await load(id)).totalCents, {}, card());
const extend = (id: string, end: Date) => requestExtensionAction(id, {}, extensionForm(end));
const lastExtension = async (id: string) => (await load(id)).extensions.at(-1)!;
const move = (id: string, start: Date, end: Date, more: Record<string, string> = {}) =>
  rescheduleBookingAction(id, "fr", {}, datesForm(start, end, more));
const handOver = (id: string) => recordInspection(staff, id, "PICKUP", report(), []);
const takeBack = (id: string) =>
  recordInspection(staff, id, "RETURN", report({ mileageKm: 10_100 }), []);

beforeEach(async () => {
  await resetDatabase();
  customer = await makeVerifiedCustomer();
  car = await makeVehicle();
  staff = await makeStaff();
  who.user = customer;
  who.staff = staff;
});
afterEach(() => vi.useRealTimers());
afterAll(() => prisma.$disconnect());

describe("counter payment", () => {
  it("is refused when the customer has extended since the page was read", async () => {
    const id = await book(inDays(2), inDays(3));
    const { totalCents: shown } = await load(id);
    expect(await extend(id, inDays(32))).toEqual({ sent: true });
    expect(await recordPaymentAction(id, shown, {}, card())).toEqual({ error: "balanceChanged" });
    expect((await load(id)).invoices).toHaveLength(0);
    expect(await payAtCounter(id)).toEqual({});
    expect(await paidOn(id)).toBe((await load(id)).totalCents);
  });

  it("agrees with the invoice when an agency offer is applied at the same moment", async () => {
    await prisma.discount.create({ data: { name: "Offer", percent: 50, active: false } });
    for (let i = 0; i < RUNS; i++) {
      customer = await makeVerifiedCustomer();
      car = await makeVehicle();
      await prisma.discount.updateMany({ data: { active: false } });
      const id = await book(inDays(1), inDays(11));
      await prisma.discount.updateMany({ data: { active: true } });
      await together(
        () => recordCounterPayment(id, byCard(staff), new Date()),
        () => applyAgencyOffer(id, "Staff", new Date()),
        i % 6,
      );
      const { invoices, totalCents } = await load(id);
      expect([invoices[0].totalCents, await paidOn(id)]).toEqual([totalCents, totalCents]);
    }
  });
});

describe("keys", () => {
  it("wait for the balance of a corrected invoice", async () => {
    const id = await book(inDays(1), inDays(2));
    await payAtCounter(id);
    expect(await move(id, inDays(1), inDays(31))).toEqual({ done: true });
    expect(await handOver(id)).toEqual({ ok: false, error: "paymentMissing" });
    const owed = (await load(id)).totalCents - (await paidOn(id));
    expect(await settleBalanceAction(id, owed, {}, card())).toEqual({});
    expect(await handOver(id)).toMatchObject({ ok: true });
  });

  it("wait for an extension billed apart", async () => {
    const id = await book(inDays(1), inDays(2));
    await payAtCounter(id);
    await extend(id, inDays(40));
    expect((await handOver(id)).ok).toBe(false);
    const { id: extension } = await lastExtension(id);
    expect(await recordExtensionPaymentAction(extension, {}, card())).toEqual({});
    expect(await handOver(id)).toMatchObject({ ok: true });
  });

  it("are given when it is the agency that owes money", async () => {
    const id = await book(inDays(1), inDays(5));
    await payAtCounter(id);
    expect(await move(id, inDays(1), inDays(3))).toEqual({ done: true });
    expect(await handOver(id)).toMatchObject({ ok: true });
  });
});

describe("extension", () => {
  it("keeps the discount of the booking, even past its longest duration (owner's decision)", async () => {
    await prisma.discount.create({
      data: { name: "Short", percent: 50, minDays: 1, maxDays: 2 },
    });
    const id = await book(inDays(2), inDays(4), {}, 4000);
    expect(await extend(id, inDays(12))).toEqual({ sent: true });
    expect(await load(id)).toMatchObject({ endAt: inDays(12), totalCents: 20_000 });
  });

  it("never paid can be withdrawn once, a paid one cannot", async () => {
    const id = await book(inDays(1), inDays(2));
    await payAtCounter(id);
    expect(await handOver(id)).toMatchObject({ ok: true });
    const before = await load(id);
    await extend(id, inDays(40));
    expect(await takeBack(id)).toEqual({ ok: false, error: "extensionUnpaid" });

    const { id: unpaid } = await lastExtension(id);
    const answers = await Promise.all([
      withdrawExtensionAction(unpaid),
      withdrawExtensionAction(unpaid),
    ]);
    expect(answers).toHaveLength(2);
    expect(answers).toEqual(expect.arrayContaining([{}, { error: "statusChanged" }]));
    const { totalCents, endAt, discountCents } = before;
    expect(await load(id)).toMatchObject({ totalCents, endAt, discountCents });
    expect(await recordExtensionPaymentAction(unpaid, {}, card())).toEqual({
      error: "paymentNotDue",
    });

    await extend(id, inDays(4));
    const { id: paid } = await lastExtension(id);
    expect(await recordExtensionPaymentAction(paid, {}, card())).toEqual({});
    expect(await withdrawExtensionAction(paid)).toEqual({ error: "statusChanged" });
    expect(await takeBack(id)).toMatchObject({ ok: true });
  });

  it("asked before a change of price is not accepted at the former one", async () => {
    const id = await book(inDays(20), inDays(30));
    await requestExtension(customer.id, id, inDays(40, 14), new Date()); // at night: staff decides
    await prisma.discount.create({ data: { name: "Offer", percent: 50 } });
    expect(await applyAgencyOffer(id, "Staff", new Date())).not.toBeNull();
    const { id: request, status } = await lastExtension(id);
    expect(status).toBe("REQUESTED");
    expect(await decideExtensionAction(request, true)).toEqual({ error: "statusChanged" });
    expect(await decideExtensionAction(request, false)).toEqual({}); // refused, then asked again
  });

  it("paid after the cancellation: refunded online, refused at the counter", async () => {
    const id = await book(inDays(2), inDays(3));
    await payAtCounter(id);
    await extend(id, inDays(12));
    const extension = await lastExtension(id);
    await cancelBookingAction(id, {}, form({ reason: "customerRequest" }));

    expect(await recordExtensionPaymentAction(extension.id, {}, card())).toEqual({
      error: "paymentNotDue",
    });
    const refund = vi.fn(async () => ({}));
    const stripe = { refunds: { create: refund } } as unknown as Parameters<
      typeof recordOnlineExtensionPayment
    >[1];
    const intent = {
      id: "pi_1",
      amount_received: extension.extraCents,
      metadata: { extensionId: extension.id },
    } as unknown as Parameters<typeof recordOnlineExtensionPayment>[0];
    await recordOnlineExtensionPayment(intent, stripe, new Date());
    expect(refund).toHaveBeenCalledTimes(1);
    expect(await prisma.invoice.count({ where: { extensionId: extension.id } })).toBe(0);
  });
});

describe("discount request", () => {
  it("does not follow the booking to other dates", async () => {
    // 14 h later than 10:00 is midnight: a night request, still PENDING.
    const id = await book(inDays(20, 14), inDays(24, 14));
    await prisma.discount.create({
      data: { name: "Week", percent: 80, startsAt: inDays(19), endsAt: inDays(22) },
    });
    expect(await requestDiscount(customer.id, id, new Date())).toBe(true);
    const { id: request } = await prisma.discountRequest.findFirstOrThrow();
    expect(await approveNightBookingAction(id)).toEqual({});
    expect(await move(id, inDays(40), inDays(44))).toEqual({ done: true });
    const { totalCents } = await load(id);
    expect(await decideDiscountRequestAction(request, true)).toEqual({ error: "statusChanged" });
    expect((await load(id)).totalCents).toBe(totalCents);
    // Back on dates of the offer, it is proposed again.
    expect(await move(id, inDays(20), inDays(24))).toEqual({ done: true });
    expect(await findAgencyOffer(id, new Date())).not.toBeNull();
  });
});

describe("courtesy car (D34)", () => {
  const RATE = 3200;
  const partner = { orderNumber: "BC-1", plate: "AB-123-CD", repairOrder: "OR-1" };
  const loan = (start: Date, end: Date, days: number) =>
    book(start, end, { createdByStaffName: "Staff", partner }, days * RATE);
  beforeEach(async () => {
    await prisma.servicePartner.create({
      data: { companyName: "Garage", billingEmail: "sav@example.test", dailyRateCents: RATE },
    });
  });

  it("keeps the partner's rate when its dates move", async () => {
    const id = await loan(inDays(1), inDays(4), 3);
    expect(await move(id, inDays(1), inDays(4), { rate: "1000", rateNote: "x" })).toEqual({
      error: "invalidRate",
    });
    // The form sends the rate back unchanged.
    expect(await move(id, inDays(1), inDays(5), { rate: "32,00" })).toEqual({ done: true });
    expect((await load(id)).totalCents).toBe(4 * RATE);
  });

  it("back late is billed on the real days", async () => {
    const start = inDays(1);
    const id = await loan(start, inDays(3), 2);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(start);
    expect(await handOver(id)).toMatchObject({ ok: true });
    vi.setSystemTime(new Date(+start + 7 * DAY - HOUR));
    expect(await takeBack(id)).toMatchObject({ ok: true });
    expect((await load(id)).invoices.map((invoice) => invoice.totalCents)).toEqual([7 * RATE]);
  });
});

it("a cancelled booking is not paid at the counter", async () => {
  const id = await book(inDays(2), inDays(3));
  const { totalCents } = await load(id);
  await cancelBooking(id, { reason: "customerRequest", note: null }, new Date(), "Staff");
  expect((await recordPaymentAction(id, totalCents, {}, card())).error).toBeDefined();
  expect(await paidOn(id)).toBe(0);
});
