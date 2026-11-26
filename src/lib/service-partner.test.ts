import { describe, expect, it } from "vitest";
import { parseServicePartnerForm, readOrderNumber } from "./service-partner";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  const all = {
    companyName: "Citroën Saint-Denis",
    billingEmail: " Compta@Example.com ",
    dailyRate: "25,00",
    ...values,
  };
  for (const [k, v] of Object.entries(all)) data.set(k, v);
  return data;
};

describe("parseServicePartnerForm", () => {
  it("reads the partner, email lower-cased, rate in cents", () => {
    expect(parseServicePartnerForm(form({ address: "", vatNumber: " FR123 " }))).toEqual({
      ok: true,
      value: {
        companyName: "Citroën Saint-Denis",
        address: null,
        vatNumber: "FR123",
        billingEmail: "compta@example.com",
        dailyRateCents: 2500,
      },
    });
  });
  it("refuses a missing name, a bad email or a zero rate", () => {
    expect(parseServicePartnerForm(form({ companyName: " " }))).toEqual({
      ok: false,
      error: "invalidName",
    });
    expect(parseServicePartnerForm(form({ billingEmail: "compta" }))).toEqual({
      ok: false,
      error: "invalidEmail",
    });
    for (const dailyRate of ["0", "abc", ""]) {
      expect(parseServicePartnerForm(form({ dailyRate }))).toEqual({
        ok: false,
        error: "invalidRate",
      });
    }
  });
});

describe("readOrderNumber", () => {
  it("keeps a trimmed number, refuses an empty or too long one", () => {
    expect(readOrderNumber(" OR-12345 ")).toBe("OR-12345");
    expect(readOrderNumber("  ")).toBeNull();
    expect(readOrderNumber(undefined)).toBeNull();
    expect(readOrderNumber("x".repeat(41))).toBeNull();
  });
});
