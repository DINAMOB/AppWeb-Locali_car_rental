import { describe, expect, it } from "vitest";
import {
  canHoldDepositOnline,
  depositCheckoutParams,
  extensionCheckoutParams,
  holdFromIntent,
  isDepositSecured,
  needsDeposit,
} from "./deposit";

const booking = {
  status: "PENDING",
  depositStatus: "NONE" as const,
  startAt: new Date("2026-12-10T05:00:00Z"),
  endAt: new Date("2026-12-13T05:00:00Z"),
};

describe("canHoldDepositOnline", () => {
  it("opens 5 days before pick-up, not earlier", () => {
    expect(canHoldDepositOnline(booking, new Date("2026-12-05T04:59:00Z"))).toBe(false);
    expect(canHoldDepositOnline(booking, new Date("2026-12-05T05:00:00Z"))).toBe(true);
  });
  it("closes with the rental, and once the deposit is secured", () => {
    expect(canHoldDepositOnline(booking, new Date("2026-12-13T05:00:00Z"))).toBe(false);
    const held = { ...booking, depositStatus: "HELD" as const };
    expect(canHoldDepositOnline(held, new Date("2026-12-09T05:00:00Z"))).toBe(false);
  });
  it("reopens after a hold lapsed", () => {
    const lapsed = { ...booking, status: "CONFIRMED", depositStatus: "RELEASED" as const };
    expect(canHoldDepositOnline(lapsed, new Date("2026-12-09T05:00:00Z"))).toBe(true);
  });
  it("is closed on a cancelled booking", () => {
    expect(needsDeposit({ status: "CANCELLED", depositStatus: "NONE" })).toBe(false);
  });
});

describe("isDepositSecured", () => {
  it("accepts a hold or the counter, not a released deposit", () => {
    expect(isDepositSecured("HELD")).toBe(true);
    expect(isDepositSecured("ON_SITE")).toBe(true);
    expect(isDepositSecured("NONE")).toBe(false);
    expect(isDepositSecured("RELEASED")).toBe(false);
  });
});

describe("depositCheckoutParams", () => {
  const params = depositCheckoutParams({
    bookingId: "b",
    reference: "LOC-AAAAAA",
    label: "Caution",
    depositCents: 70_000,
    email: "c@example.com",
    locale: "fr",
    successUrl: "https://x/ok",
    cancelUrl: "https://x/no",
  });
  it("only authorises: the money is not taken", () => {
    expect(params.payment_intent_data?.capture_method).toBe("manual");
    expect(params.payment_method_options?.card?.request_extended_authorization).toBe(
      "if_available",
    );
  });
  it("carries the booking on the payment intent, which the webhook reads", () => {
    expect(params.payment_intent_data?.metadata).toMatchObject({ bookingId: "b" });
    expect(params.line_items?.[0].price_data?.unit_amount).toBe(70_000);
  });
});

describe("holdFromIntent", () => {
  const intent = {
    id: "pi_1",
    status: "requires_capture",
    amount_capturable: 70_000,
    metadata: { bookingId: "b" },
  };
  it("reads a hold on one of our bookings", () => {
    expect(holdFromIntent(intent)).toEqual({
      bookingId: "b",
      intentId: "pi_1",
      amountCents: 70_000,
    });
  });
  it("ignores other payments and states", () => {
    expect(holdFromIntent({ ...intent, metadata: {} })).toBeNull();
    expect(holdFromIntent({ ...intent, status: "succeeded" })).toBeNull();
  });
});

describe("extensionCheckoutParams", () => {
  const params = extensionCheckoutParams({
    bookingId: "b",
    extensionId: "e",
    reference: "LOC-AAAAAA",
    label: "Prolongation",
    amountCents: 5_600,
    email: "c@example.com",
    locale: "fr",
    successUrl: "https://x/ok",
    cancelUrl: "https://x/no",
  });
  it("charges at once, unlike the deposit", () => {
    expect(params.payment_intent_data?.capture_method).toBeUndefined();
    expect(params.line_items?.[0].price_data?.unit_amount).toBe(5_600);
  });
  it("carries the extension on the payment intent", () => {
    expect(params.payment_intent_data?.metadata).toMatchObject({
      extensionId: "e",
      bookingId: "b",
    });
  });
});
