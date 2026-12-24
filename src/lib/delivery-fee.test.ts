import { describe, expect, it } from "vitest";
import { keptQuotedFee, MAX_DELIVERY_FEE_CENTS, quoteDelivery } from "./delivery-fee";

const settings = {
  ratePerKmCents: 60,
  flatFeeCents: 1500,
  nightRatePerKmCents: 90,
  nightFlatFeeCents: 2500,
};

describe("quoteDelivery", () => {
  it("prices a night trip at the night rates, each trip on its own", () => {
    // 28 km one way: 56 km driven. Day: 15 € + 56 × 0,60 €; night: 25 € + 56 × 0,90 €.
    expect(quoteDelivery([{ km: 28, night: true }], settings).feeCents).toBe(2500 + 56 * 90);
    expect(quoteDelivery([{ km: 28 }, { km: 28, night: true }], settings).feeCents).toBe(
      1500 + 56 * 60 + 2500 + 56 * 90,
    );
    expect(quoteDelivery([{ km: null, night: true }], settings).feeCents).toBe(2500);
  });
  it("is free at the agency", () => {
    expect(quoteDelivery([], settings)).toEqual({ feeCents: 0, km: 0, unverified: false });
  });
  it("bills the road there and back plus the flat fee", () => {
    // Saint-Denis → Saint-Paul: 27.8 km one way, 56 km driven: 56 × 0.60 + 15 = 48.60 €.
    expect(quoteDelivery([{ km: 27.8 }], settings)).toEqual({
      feeCents: 4860,
      km: 56,
      unverified: false,
    });
    expect(quoteDelivery([{ km: 27.8 }, { km: 10 }], settings).feeCents).toBe(4860 + 2700);
  });
  it("keeps an address the API could not check, flat fee only", () => {
    expect(quoteDelivery([{ km: null }, { km: 10 }], settings)).toEqual({
      feeCents: 1500 + 2700,
      km: null,
      unverified: true,
    });
  });
});

describe("readDeliveryFee", () => {
  it("reads euros typed by staff", async () => {
    const { readDeliveryFee } = await import("./delivery-fee");
    expect(readDeliveryFee("")).toBeNull();
    expect(readDeliveryFee(" 48,6 € ")).toBe(4860);
    expect(readDeliveryFee("0")).toBe(0);
    expect(readDeliveryFee("-5")).toBe("invalid");
    expect(readDeliveryFee("5000")).toBe("invalid");
  });
});

describe("keptQuotedFee", () => {
  const unverified = { feeCents: 1500, km: null, unverified: true };
  const measured = { feeCents: 3900, km: 40, unverified: false };

  it("keeps the summary's fee when the distance cannot be measured again", () => {
    expect(keptQuotedFee("3900", unverified)).toBe(3900);
  });

  it("keeps the new quote when it was measured, or nothing was quoted", () => {
    expect(keptQuotedFee("3900", measured)).toBeNull();
    expect(keptQuotedFee(undefined, unverified)).toBeNull();
  });

  it("never goes below the flat fees nor above what staff could type", () => {
    expect(keptQuotedFee("1000", unverified)).toBeNull();
    expect(keptQuotedFee(String(MAX_DELIVERY_FEE_CENTS + 1), unverified)).toBeNull();
    expect(keptQuotedFee("-5", unverified)).toBeNull();
    expect(keptQuotedFee("39.5", unverified)).toBeNull();
  });
});
