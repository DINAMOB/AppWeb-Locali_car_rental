import { describe, expect, it } from "vitest";
import {
  optionsDailyCents,
  optionTotalCents,
  pickOptions,
  readOptionIds,
  readOptionRate,
} from "./rental-options";

const TENT = {
  id: "8d6d0f1e-6a4b-4a63-9a0e-2f8f0f6b1a01",
  name: "Tente de toit",
  dailyRateCents: 1500,
};
const SEAT = {
  id: "8d6d0f1e-6a4b-4a63-9a0e-2f8f0f6b1a02",
  name: "Siège bébé",
  dailyRateCents: 500,
};
/** Another car's option, or one switched off: not in what this car offers. */
const OTHER = "8d6d0f1e-6a4b-4a63-9a0e-2f8f0f6b1a03";

describe("pickOptions (createBooking accepts only what the car offers)", () => {
  it("keeps the ticked options of this car", () => {
    expect(pickOptions([TENT, SEAT], [SEAT.id])).toEqual({ ok: true, options: [SEAT] });
    expect(pickOptions([TENT, SEAT], [])).toEqual({ ok: true, options: [] });
  });
  it("refuses the whole choice for an option another car has, or switched off", () => {
    expect(pickOptions([TENT, SEAT], [TENT.id, OTHER])).toEqual({ ok: false });
    expect(pickOptions([], [TENT.id])).toEqual({ ok: false });
  });
  it("counts an option ticked twice once", () => {
    expect(pickOptions([TENT], [TENT.id, TENT.id])).toEqual({ ok: true, options: [TENT] });
  });
});

describe("readOptionIds", () => {
  it("reads one or several ids, ids only, no duplicates", () => {
    expect(readOptionIds(TENT.id)).toEqual([TENT.id]);
    expect(readOptionIds([TENT.id, ` ${SEAT.id.toUpperCase()} `, TENT.id])).toEqual([
      TENT.id,
      SEAT.id,
    ]);
    expect(readOptionIds(["1 OR 1=1", ""])).toEqual([]);
    expect(readOptionIds(undefined)).toEqual([]);
  });
});

describe("readOptionRate", () => {
  it("reads euros into cents", () => {
    expect(readOptionRate("15")).toBe(1500);
    expect(readOptionRate("12,50")).toBe(1250);
    expect(readOptionRate("0")).toBeNull();
    expect(readOptionRate("-5")).toBeNull();
    expect(readOptionRate("abc")).toBeNull();
  });
});

describe("optionsDailyCents", () => {
  it("adds the rates per day", () => {
    expect(optionsDailyCents([TENT, SEAT])).toBe(2000);
    expect(optionsDailyCents([])).toBe(0);
  });
});

describe("packages (D54): one price for the whole rental", () => {
  const CHILD_SEAT = { dailyRateCents: 1500, unit: "RENTAL" as const };
  it("bills a package once, whatever the number of days", () => {
    expect(optionTotalCents(CHILD_SEAT, 1)).toBe(1500);
    expect(optionTotalCents(CHILD_SEAT, 10)).toBe(1500);
    expect(optionTotalCents({ dailyRateCents: 300 }, 7)).toBe(2100); // per day by default
  });
  it("adds nothing per extra day of an extension", () => {
    expect(optionsDailyCents([CHILD_SEAT, { dailyRateCents: 300, unit: "DAY" }])).toBe(300);
  });
});
