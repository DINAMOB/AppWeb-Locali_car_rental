import { describe, expect, it } from "vitest";
import { splitVat } from "./invoice";
import { quoteRental } from "./rental-quote";

const VEHICLE = { dailyRateCents: 4900, depositCents: 80000 };
const at = (iso: string) => new Date(iso);
const RULE = {
  id: "rule",
  percent: 10,
  minDays: 1,
  maxDays: null,
  userId: null,
  vehicleId: null,
  category: null,
  startsAt: null,
  endsAt: null,
};

describe("quoteRental", () => {
  it("multiplies the billed days by the daily rate", () => {
    const quote = quoteRental(VEHICLE, {
      start: at("2026-12-20T05:00Z"),
      end: at("2026-12-23T05:00Z"),
    });
    expect(quote.days).toBe(3);
    expect(quote.totalCents).toBe(14700);
  });

  it("bills one more day as soon as the return passes a 24 h mark", () => {
    const quote = quoteRental(VEHICLE, {
      start: at("2026-12-20T05:00Z"),
      end: at("2026-12-23T05:15Z"),
    });
    expect(quote.days).toBe(4);
    expect(quote.totalCents).toBe(19600);
  });

  it("extracts the VAT from the total like the invoice will", () => {
    const quote = quoteRental(VEHICLE, {
      start: at("2026-12-20T05:00Z"),
      end: at("2026-12-23T05:00Z"),
    });
    expect(quote.vatCents).toBe(splitVat(14700, 850).vatCents);
  });

  it("takes the best discount off the total, and computes the VAT on what is left", () => {
    const low = { ...RULE, id: "low", percent: 5 };
    const high = { ...RULE, id: "high", percent: 10 };
    const quote = quoteRental(
      VEHICLE,
      { start: at("2026-12-20T05:00Z"), end: at("2026-12-23T05:00Z") },
      [low, high],
    );
    expect(quote.grossCents).toBe(14700);
    expect(quote.discount).toEqual({ id: "high", percent: 10, amountCents: 1470 });
    expect(quote.totalCents).toBe(13230);
    expect(quote.vatCents).toBe(splitVat(13230, 850).vatCents);
  });

  it("charges the full price when the rental does not qualify", () => {
    const quote = quoteRental(
      VEHICLE,
      { start: at("2026-12-20T05:00Z"), end: at("2026-12-23T05:00Z") },
      [{ ...RULE, minDays: 7 }],
    );
    expect(quote.discount).toBeNull();
    expect(quote.totalCents).toBe(quote.grossCents);
  });

  it("adds the options per day after the discount, never discounted (D47)", () => {
    const tent = { id: "tent", name: "Tente de toit", dailyRateCents: 1500 };
    const seat = { id: "seat", name: "Siège bébé", dailyRateCents: 500 };
    const quote = quoteRental(
      VEHICLE,
      { start: at("2026-12-20T05:00Z"), end: at("2026-12-23T05:00Z") },
      [RULE],
      [tent, seat],
    );
    // 3 days: 147.00 - 10 % = 132.30, plus 3 × (15 + 5) = 60.00 of options.
    expect(quote.discount?.amountCents).toBe(1470);
    expect(quote.options).toEqual([
      { id: "tent", name: "Tente de toit", dailyRateCents: 1500, totalCents: 4500 },
      { id: "seat", name: "Siège bébé", dailyRateCents: 500, totalCents: 1500 },
    ]);
    expect(quote.optionsCents).toBe(6000);
    expect(quote.totalCents).toBe(13230 + 6000);
    expect(quote.vatCents).toBe(splitVat(19230, 850).vatCents);
  });

  it("has no option line without options", () => {
    const quote = quoteRental(VEHICLE, {
      start: at("2026-12-20T05:00Z"),
      end: at("2026-12-21T05:00Z"),
    });
    expect(quote.options).toEqual([]);
    expect(quote.optionsCents).toBe(0);
  });

  it("keeps the deposit out of the total", () => {
    const quote = quoteRental(VEHICLE, {
      start: at("2026-12-20T05:00Z"),
      end: at("2026-12-21T05:00Z"),
    });
    expect(quote.totalCents).toBe(4900);
    expect(quote.depositCents).toBe(80000);
  });
});
