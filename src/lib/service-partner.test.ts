import { describe, expect, it } from "vitest";
import {
  findOrderDetails,
  parseServicePartnerForm,
  readOrderNumber,
  readPlate,
} from "./service-partner";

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

describe("readPlate", () => {
  it("tidies current and older plates", () => {
    expect(readPlate(" ab 123 cd ")).toBe("AB-123-CD");
    expect(readPlate("AB-123-CD")).toBe("AB-123-CD");
    expect(readPlate("123 abc 974")).toBe("123 ABC 974");
  });
  it("refuses what is not a plate", () => {
    expect(readPlate("")).toBeNull();
    expect(readPlate("ABCDEF")).toBeNull();
  });
});

describe("findOrderDetails", () => {
  it("reads the order number after its label and the plate", () => {
    const text =
      "CITROEN SAINT-DENIS\nBon de commande N° : 784512\nVéhicule : C3 immat. GE 101 AE\n";
    expect(findOrderDetails(text)).toEqual({
      orderNumber: "784512",
      plate: "GE-101-AE",
      repairOrder: null,
    });
  });
  it("reads a repair order and an older plate", () => {
    const text = "Ordre de réparation OR-2026-0042\nImmatriculation 4521 AB 974";
    expect(findOrderDetails(text)).toEqual({
      orderNumber: null,
      plate: "4521 AB 974",
      repairOrder: "OR-2026-0042",
    });
  });
  it("tells the order number from the repair order", () => {
    const text = "BC n° A1234\nOR n° : 45-7788\nVéhicule GE-101-AE\nOrdre client ORANGE";
    expect(findOrderDetails(text)).toEqual({
      orderNumber: "A1234",
      plate: "GE-101-AE",
      repairOrder: "45-7788",
    });
  });
  it("reads a repair order written without accents", () => {
    expect(findOrderDetails("ORDRE DE REPARATION N 99881").repairOrder).toBe("99881");
  });
  it("gives nothing it cannot find", () => {
    expect(findOrderDetails("illisible")).toEqual({
      orderNumber: null,
      plate: null,
      repairOrder: null,
    });
  });
});
