import { describe, expect, it } from "vitest";
import {
  bestDiscount,
  discountAmountCents,
  discountsForVehicle,
  durationKind,
  parseDiscountForm,
  type DiscountRule,
} from "./discount";

const rule = (over: Partial<DiscountRule> = {}): DiscountRule => ({
  id: "r",
  percent: 10,
  minDays: 1,
  maxDays: null,
  userId: null,
  vehicleId: null,
  category: null,
  startsAt: null,
  endsAt: null,
  ...over,
});
const START = new Date("2026-12-20T05:00:00Z");
const CAR = { id: "00000000-0000-4000-8000-000000000001", category: "SUV" as const };

describe("discountsForVehicle", () => {
  it("keeps the fleet-wide rules, the vehicle's category and the vehicle itself", () => {
    const fleet = rule({ id: "fleet" });
    const category = rule({ id: "category", category: "SUV" });
    const vehicle = rule({ id: "vehicle", vehicleId: CAR.id });
    const otherCategory = rule({ category: "CITY" });
    const otherVehicle = rule({ vehicleId: "00000000-0000-4000-8000-000000000002" });
    expect(
      discountsForVehicle([fleet, category, vehicle, otherCategory, otherVehicle], CAR).map(
        (r) => r.id,
      ),
    ).toEqual(["fleet", "category", "vehicle"]);
  });
});

describe("bestDiscount", () => {
  it("takes the highest percentage, never several", () => {
    const rules = [rule({ id: "low", percent: 5 }), rule({ id: "high", percent: 20 })];
    expect(bestDiscount(rules, { start: START, days: 3 })?.id).toBe("high");
  });
  it("needs the minimum number of days", () => {
    const rules = [rule({ minDays: 7 })];
    expect(bestDiscount(rules, { start: START, days: 6 })).toBeNull();
    expect(bestDiscount(rules, { start: START, days: 7 })).not.toBeNull();
  });
  it("respects a maximum length, and an exact one", () => {
    const range = [rule({ minDays: 3, maxDays: 5 })];
    expect(bestDiscount(range, { start: START, days: 2 })).toBeNull();
    expect(bestDiscount(range, { start: START, days: 5 })).not.toBeNull();
    expect(bestDiscount(range, { start: START, days: 6 })).toBeNull();
    const exact = [rule({ minDays: 3, maxDays: 3 })];
    expect(bestDiscount(exact, { start: START, days: 3 })).not.toBeNull();
    expect(bestDiscount(exact, { start: START, days: 4 })).toBeNull();
  });
  it("looks at the pick-up, end of the window excluded", () => {
    const rules = [rule({ startsAt: START, endsAt: new Date("2026-12-21T05:00:00Z") })];
    expect(bestDiscount(rules, { start: START, days: 1 })).not.toBeNull();
    expect(bestDiscount(rules, { start: new Date(START.getTime() - 1), days: 1 })).toBeNull();
    expect(bestDiscount(rules, { start: new Date("2026-12-21T05:00:00Z"), days: 1 })).toBeNull();
  });
  it("gives nothing without a rule", () => {
    expect(bestDiscount([], { start: START, days: 30 })).toBeNull();
  });
});

describe("durationKind", () => {
  it("names each kind of length", () => {
    expect(durationKind(1, null)).toBe("any");
    expect(durationKind(7, null)).toBe("from");
    expect(durationKind(1, 5)).toBe("upTo");
    expect(durationKind(3, 3)).toBe("exact");
    expect(durationKind(1, 1)).toBe("exact");
    expect(durationKind(3, 5)).toBe("between");
  });
});

describe("discountAmountCents", () => {
  it("rounds half up to whole cents", () => {
    expect(discountAmountCents(8400, 10)).toBe(840);
    expect(discountAmountCents(1005, 10)).toBe(101); // 100.5
    expect(discountAmountCents(1004, 10)).toBe(100); // 100.4
  });
});

describe("parseDiscountForm", () => {
  const form = (values: Record<string, string>) => {
    const data = new FormData();
    const all = { name: "Noël", percent: "10", minDays: "1", scope: "all", ...values };
    for (const [k, v] of Object.entries(all)) data.set(k, v);
    return data;
  };

  it("reads a fleet-wide discount without dates", () => {
    expect(parseDiscountForm(form({}))).toEqual({
      ok: true,
      value: {
        name: "Noël",
        code: null,
        percent: 10,
        minDays: 1,
        maxDays: null,
        clientEmail: null,
        vehicleId: null,
        category: null,
        startsAt: null,
        endsAt: null,
      },
    });
  });
  it("reads a promo code, upper-cased, and refuses a malformed one", () => {
    const parsed = parseDiscountForm(form({ code: " ete-2027 " }));
    expect(parsed.ok && parsed.value.code).toBe("ETE-2027");
    expect(parseDiscountForm(form({ code: "été 27" }))).toEqual({
      ok: false,
      error: "invalidCode",
    });
  });
  it("reads the scope", () => {
    const category = parseDiscountForm(form({ scope: "category:SUV" }));
    expect(category.ok && category.value.category).toBe("SUV");
    const vehicle = parseDiscountForm(form({ scope: `vehicle:${CAR.id}` }));
    expect(vehicle.ok && vehicle.value.vehicleId).toBe(CAR.id);
  });
  it("reads a customer and a length, combined with a vehicle", () => {
    const parsed = parseDiscountForm(
      form({
        scope: `vehicle:${CAR.id}`,
        clientEmail: " Marie@Example.com ",
        minDays: "3",
        maxDays: "5",
      }),
    );
    expect(parsed.ok && parsed.value).toMatchObject({
      vehicleId: CAR.id,
      clientEmail: "marie@example.com",
      minDays: 3,
      maxDays: 5,
    });
  });
  it("refuses a malformed customer address", () => {
    expect(parseDiscountForm(form({ clientEmail: "marie" }))).toEqual({
      ok: false,
      error: "clientNotFound",
    });
  });
  it("refuses a maximum under the minimum", () => {
    for (const maxDays of ["2", "0", "1.5", "abc"]) {
      expect(parseDiscountForm(form({ minDays: "3", maxDays }))).toEqual({
        ok: false,
        error: "invalidDuration",
      });
    }
  });
  it("refuses an unknown scope", () => {
    for (const scope of ["", "category:BOAT", "vehicle:nope", "other:x"]) {
      expect(parseDiscountForm(form({ scope }))).toEqual({ ok: false, error: "invalidForm" });
    }
  });
  it("refuses a percentage out of range or not whole", () => {
    for (const percent of ["0", "91", "12.5", "abc", ""]) {
      expect(parseDiscountForm(form({ percent }))).toEqual({
        ok: false,
        error: "invalidPercent",
      });
    }
  });
  it("includes the last day: agency midnight of the next day", () => {
    const parsed = parseDiscountForm(form({ from: "2026-12-20", to: "2026-12-20" }));
    expect(parsed.ok && parsed.value.startsAt?.toISOString()).toBe("2026-12-19T20:00:00.000Z");
    expect(parsed.ok && parsed.value.endsAt?.toISOString()).toBe("2026-12-20T20:00:00.000Z");
  });
  it("refuses an end before the start", () => {
    expect(parseDiscountForm(form({ from: "2026-12-20", to: "2026-12-19" }))).toEqual({
      ok: false,
      error: "invalidDates",
    });
  });
});
