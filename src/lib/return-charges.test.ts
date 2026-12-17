import { describe, expect, it } from "vitest";
import { buildInvoiceContent } from "./invoice";
import {
  NO_RETURN_CHARGES,
  chargesTotalCents,
  parseChargeForm,
  parseReturnChargeSettings,
  proposeFuel,
  proposeLateReturn,
  proposeReturnCharges,
  type ReturnChargeSettings,
} from "./return-charges";

const scale: ReturnChargeSettings = {
  lateReturnGraceMinutes: 30,
  lateReturnHourCents: 1000,
  fuelEighthCents: 800,
  fuelServiceFeeCents: 1500,
};
const end = new Date("2026-12-20T05:00:00Z"); // 09:00 at the agency
const after = (minutes: number) => new Date(end.getTime() + minutes * 60_000);
const late = (minutes: number, s = scale, dailyRateCents = 4000) =>
  proposeLateReturn({ endAt: end, returnedAt: after(minutes), dailyRateCents }, s);

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("proposeLateReturn", () => {
  it("proposes nothing when the scale is off, on time or within the grace period", () => {
    expect(late(120, NO_RETURN_CHARGES)).toBeNull();
    expect(late(-60)).toBeNull();
    expect(late(0)).toBeNull();
    expect(late(30)).toBeNull();
  });

  it("charges every started hour since the planned end once the grace period is over", () => {
    expect(late(31)).toEqual({ kind: "LATE_RETURN", quantity: 1, amountCents: 1000 });
    expect(late(61)).toEqual({ kind: "LATE_RETURN", quantity: 2, amountCents: 2000 });
  });

  it("never charges more than the daily rate per started day", () => {
    expect(late(10 * 60)).toMatchObject({ quantity: 10, amountCents: 4000 });
    expect(late(24 * 60)).toMatchObject({ quantity: 24, amountCents: 4000 });
    // One day and two hours: a day, then the hours.
    expect(late(25 * 60 + 30)).toMatchObject({ quantity: 26, amountCents: 4000 + 2000 });
  });

  it("charges from the first minute without grace", () => {
    expect(late(1, { ...scale, lateReturnGraceMinutes: 0 })).toMatchObject({ amountCents: 1000 });
  });
});

describe("proposeFuel", () => {
  it("charges each missing eighth plus the service fee once", () => {
    expect(proposeFuel({ pickupEighths: 8, returnEighths: 5 }, scale)).toEqual({
      kind: "FUEL",
      quantity: 3,
      amountCents: 3 * 800 + 1500,
    });
    expect(
      proposeFuel({ pickupEighths: 8, returnEighths: 7 }, { ...scale, fuelServiceFeeCents: null }),
    ).toMatchObject({ amountCents: 800 });
  });

  it("proposes nothing when full enough or the scale is off", () => {
    expect(proposeFuel({ pickupEighths: 6, returnEighths: 6 }, scale)).toBeNull();
    expect(proposeFuel({ pickupEighths: 6, returnEighths: 8 }, scale)).toBeNull();
    expect(proposeFuel({ pickupEighths: 8, returnEighths: 0 }, NO_RETURN_CHARGES)).toBeNull();
  });
});

describe("proposeReturnCharges", () => {
  const booking = {
    endAt: end,
    plannedEndAt: null,
    dailyRateCents: 4000,
    pickup: { fuelEighths: 8 },
    returned: { fuelEighths: 6, createdAt: after(90) },
  };

  it("proposes both fees of a late return with fuel missing", () => {
    expect(proposeReturnCharges(booking, scale).map((p) => [p.kind, p.amountCents])).toEqual([
      ["LATE_RETURN", 2000],
      ["FUEL", 3100],
    ]);
  });

  it("never treats an early return as late, and waits for the return report", () => {
    expect(
      proposeReturnCharges({ ...booking, plannedEndAt: after(600) }, scale).map((p) => p.kind),
    ).toEqual(["FUEL"]);
    expect(proposeReturnCharges({ ...booking, returned: null }, scale)).toEqual([]);
  });
});

describe("parseChargeForm", () => {
  it("accepts the proposed amount without a reason", () => {
    expect(parseChargeForm(form({ amount: "20,00" }), 2000)).toEqual({
      ok: true,
      amountCents: 2000,
      note: null,
    });
  });

  it("asks why when the amount differs from the proposal", () => {
    expect(parseChargeForm(form({ amount: "15" }), 2000)).toEqual({
      ok: false,
      error: "noteRequired",
    });
    expect(parseChargeForm(form({ amount: "15", note: " Client fidèle " }), 2000)).toEqual({
      ok: true,
      amountCents: 1500,
      note: "Client fidèle",
    });
  });

  it("refuses zero, negative and absurd amounts", () => {
    for (const amount of ["0", "-5", "abc", "20000,01"]) {
      expect(parseChargeForm(form({ amount, note: "x" }), null)).toEqual({
        ok: false,
        error: "invalidAmount",
      });
    }
  });
});

describe("parseReturnChargeSettings", () => {
  it("reads empty amounts as off and euros as cents", () => {
    expect(
      parseReturnChargeSettings(
        form({ graceMinutes: "30", lateHour: "10", fuelEighth: "", fuelService: "0" }),
      ),
    ).toEqual({
      ok: true,
      value: {
        lateReturnGraceMinutes: 30,
        lateReturnHourCents: 1000,
        fuelEighthCents: null,
        fuelServiceFeeCents: null,
      },
    });
  });

  it("refuses a negative or too long grace period and absurd amounts", () => {
    expect(parseReturnChargeSettings(form({ graceMinutes: "-1" })).ok).toBe(false);
    expect(parseReturnChargeSettings(form({ graceMinutes: "1441" })).ok).toBe(false);
    expect(parseReturnChargeSettings(form({ lateHour: "500" })).ok).toBe(false);
  });
});

describe("return fees on the invoice", () => {
  it("adds them as their own lines, never discounted, lines adding up to the total", () => {
    const charges = [
      { kind: "LATE_RETURN" as const, quantity: 2, amountCents: 2000 },
      { kind: "FUEL" as const, quantity: 3, amountCents: 3900 },
    ];
    const c = buildInvoiceContent({
      number: "F-2026-000001",
      issuedAt: new Date("2026-12-20T08:00:00Z"),
      seller: {
        name: null,
        legalForm: null,
        address: null,
        registration: null,
        vatNumber: null,
        email: null,
        phone: null,
      },
      buyer: { name: "Jo", email: "jo@example.com", address: null },
      booking: { reference: "LOC-ABC123", startAt: end, endAt: end },
      vehicle: { brand: "Peugeot", model: "208", plate: "AB-123-CD" },
      days: 3,
      dailyRateCents: 4000,
      discount: { percent: 10, amountCents: 1200 },
      charges,
      totalCents: 12_000 - 1200 + chargesTotalCents(charges),
    });
    expect(c.schema).toBe(7);
    expect(c.lines.map((l) => [l.kind, l.totalCents, l.units])).toEqual([
      ["RENTAL", 12_000, undefined],
      ["DISCOUNT", -1200, undefined],
      ["LATE_RETURN", 2000, 2],
      ["FUEL", 3900, 3],
    ]);
    for (const key of ["totalCents", "netCents", "vatCents"] as const) {
      expect(c.lines.reduce((sum, l) => sum + l[key], 0)).toBe(c[key]);
    }
  });
});
