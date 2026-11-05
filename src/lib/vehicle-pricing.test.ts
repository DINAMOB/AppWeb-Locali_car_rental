import { describe, expect, it } from "vitest";
import { suggestDailyRate } from "./vehicle-pricing";

describe("suggestDailyRate", () => {
  it("starts from the category for a new vehicle", () => {
    expect(suggestDailyRate({ category: "SUV", year: 2026 }, 2026)).toEqual({
      dailyRateCents: 5000,
      ageYears: 0,
      agePercent: 0,
    });
  });
  it("takes 5 % off per year and rounds to 50 cents", () => {
    expect(suggestDailyRate({ category: "COMPACT", year: 2023 }, 2026)).toMatchObject({
      dailyRateCents: 3000, // 35 € - 15 % = 29,75 €
      agePercent: 15,
    });
  });
  it("stops at 30 %, and a next-year model counts as new", () => {
    expect(suggestDailyRate({ category: "CITY", year: 2010 }, 2026).agePercent).toBe(30);
    expect(suggestDailyRate({ category: "CITY", year: 2027 }, 2026).ageYears).toBe(0);
  });
});
