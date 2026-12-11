// The price of a rental: pure, so the live simulation in the browser, the booking summary and
// createBooking all run the same rule.

import { bestDiscount, discountAmountCents, type DiscountRule } from "./discount";
import { splitVat, VAT_RATE_BP } from "./invoice";
import { optionTotalCents, type OptionUnit, type RentalOptionPrice } from "./rental-options";
import { rentalDays } from "./rental-search";

export type RentalQuote = {
  days: number;
  dailyRateCents: number;
  /** days × rate, before any discount. */
  grossCents: number;
  discount: { id: string; percent: number; amountCents: number } | null;
  /** Options taken (D47): days × their rate each, on top of the rental, never discounted. */
  options: {
    id: string | null;
    name: string;
    dailyRateCents: number;
    unit: OptionUnit;
    totalCents: number;
  }[];
  optionsCents: number;
  /** All taxes included, discount taken off: what the customer pays at the counter. */
  totalCents: number;
  /** VAT included in the total. */
  vatCents: number;
  vatRateBp: number;
  /** Held at handover, not charged: not part of the total. */
  depositCents: number;
};

/**
 * `rules`: the discounts of this vehicle (discountsForVehicle). `options`: those chosen (D47),
 * priced at their own rate per rental day (a package once, D54), added after the discount.
 */
export function quoteRental(
  vehicle: { dailyRateCents: number; depositCents: number },
  period: { start: Date; end: Date },
  rules: DiscountRule[] = [],
  options: readonly RentalOptionPrice[] = [],
): RentalQuote {
  const days = rentalDays(period.start, period.end);
  const grossCents = days * vehicle.dailyRateCents;
  const rule = bestDiscount(rules, { start: period.start, days });
  const discount = rule && {
    id: rule.id,
    percent: rule.percent,
    amountCents: discountAmountCents(grossCents, rule.percent),
  };
  const optionLines = options.map((o) => ({
    id: o.id ?? null,
    name: o.name,
    dailyRateCents: o.dailyRateCents,
    unit: o.unit ?? "DAY",
    totalCents: optionTotalCents(o, days),
  }));
  const optionsCents = optionLines.reduce((sum, o) => sum + o.totalCents, 0);
  const totalCents = grossCents - (discount?.amountCents ?? 0) + optionsCents;
  return {
    days,
    dailyRateCents: vehicle.dailyRateCents,
    grossCents,
    discount,
    options: optionLines,
    optionsCents,
    totalCents,
    vatCents: splitVat(totalCents, VAT_RATE_BP).vatCents,
    vatRateBp: VAT_RATE_BP,
    depositCents: vehicle.depositCents,
  };
}
