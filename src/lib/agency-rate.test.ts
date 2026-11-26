import { describe, expect, it } from "vitest";
import { readAgencyRate, readNegotiatedRate } from "./agency-rate";

describe("readAgencyRate", () => {
  it("is the vehicle's rate when empty or unchanged", () => {
    expect(readAgencyRate(undefined, 4500)).toEqual({ ok: true, cents: null });
    expect(readAgencyRate("  ", 4500)).toEqual({ ok: true, cents: null });
    expect(readAgencyRate("45,00", 4500)).toEqual({ ok: true, cents: null });
  });
  it("reads euros, with a comma or a point", () => {
    expect(readAgencyRate("39,50", 4500)).toEqual({ ok: true, cents: 3950 });
    expect(readAgencyRate("39.5 €", 4500)).toEqual({ ok: true, cents: 3950 });
  });
  it("refuses zero, a negative, a typo or an absurd amount", () => {
    for (const raw of ["0", "-10", "abc", "12,345", "10000,01"]) {
      expect(readAgencyRate(raw, 4500)).toEqual({ ok: false, error: "invalidRate" });
    }
  });
});

describe("readNegotiatedRate", () => {
  it("needs a reason when the rate differs", () => {
    expect(readNegotiatedRate("39", "", 4500)).toEqual({ ok: false, error: "rateNoteRequired" });
    expect(readNegotiatedRate("39", " Client fidèle ", 4500)).toEqual({
      ok: true,
      value: { dailyRateCents: 3900, note: "Client fidèle" },
    });
  });
  it("needs nothing at the vehicle's rate", () => {
    expect(readNegotiatedRate("", undefined, 4500)).toEqual({ ok: true, value: null });
  });
});
