import { describe, expect, it } from "vitest";
import { resolveDay, shiftYears, yearList } from "./calendar";

describe("resolveDay", () => {
  const today = "2026-11-29";
  it("reads fixed days and today", () => {
    expect(resolveDay(undefined, today)).toBeUndefined();
    expect(resolveDay("2030-01-02", today)).toBe("2030-01-02");
    expect(resolveDay("today", today)).toBe(today);
  });
  it("shifts today by whole years", () => {
    expect(resolveDay("today-16y", today)).toBe("2010-11-29");
    expect(resolveDay("today+20y", today)).toBe("2046-11-29");
  });
  it("waits for today and ignores anything else", () => {
    expect(resolveDay("today", "")).toBeUndefined();
    expect(resolveDay("tomorrow", today)).toBeUndefined();
  });
});

describe("shiftYears", () => {
  it("turns 29 February into the 28th", () => {
    expect(shiftYears("2028-02-29", -1)).toBe("2027-02-28");
    expect(shiftYears("2028-02-29", 4)).toBe("2032-02-29");
  });
});

describe("yearList", () => {
  it("offers a licence expiry well past ten years", () => {
    const years = yearList("2026-11-29", "2036-11");
    expect(years[0]).toBe(2056);
    expect(years).toContain(2041);
    expect(years.at(-1)).toBe(1926);
  });
  it("keeps to the bounds, latest first", () => {
    expect(yearList("2026-11-29", "2008-11", "1916-11-29", "2010-11-29").slice(0, 2)).toEqual([
      2010, 2009,
    ]);
  });
  it("still lists a shown year outside the default span", () => {
    expect(yearList("2026-11-29", "2070-01")[0]).toBe(2070);
  });
});
