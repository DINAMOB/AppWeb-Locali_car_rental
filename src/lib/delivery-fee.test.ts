import { describe, expect, it } from "vitest";
import { quoteDelivery } from "./delivery-fee";

const settings = { ratePerKmCents: 60, flatFeeCents: 1500 };

describe("quoteDelivery", () => {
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
