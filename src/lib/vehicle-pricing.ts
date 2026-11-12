// Suggested daily rate of a vehicle, from its category and its age. Pure and only a suggestion:
// staff sets the real rate, nothing here changes a price by itself.

import type { VehicleCategory } from "./rental-search";

/** Proposed values, to adjust to the agency's real prices. */
export const PRICING_GRID = {
  /** Daily rate of a new vehicle, all taxes included. */
  baseDailyRateCents: {
    CITY: 3000,
    COMPACT: 3500,
    SUV: 5000,
    MINIVAN: 5500,
    VAN: 6000,
  } satisfies Record<VehicleCategory, number>,
  /** Taken off per year of age, up to the maximum. */
  agePercentPerYear: 5,
  maxAgePercent: 30,
} as const;

/** Rounded to the nearest 50 cents: nobody rents a car at 31,37 €. */
const ROUND_TO_CENTS = 50;

export function suggestDailyRate(
  vehicle: { category: VehicleCategory; year: number },
  thisYear: number,
): { dailyRateCents: number; ageYears: number; agePercent: number } {
  const ageYears = Math.max(0, thisYear - vehicle.year);
  const agePercent = Math.min(
    PRICING_GRID.maxAgePercent,
    ageYears * PRICING_GRID.agePercentPerYear,
  );
  const base = PRICING_GRID.baseDailyRateCents[vehicle.category];
  const dailyRateCents =
    Math.round((base * (100 - agePercent)) / 100 / ROUND_TO_CENTS) * ROUND_TO_CENTS;
  return { dailyRateCents, ageYears, agePercent };
}
