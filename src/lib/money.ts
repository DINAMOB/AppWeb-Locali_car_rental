import type { useFormatter } from "next-intl";

// Amounts are stored in cents; display goes through next-intl's formatter (locale-aware).
type Formatter = Pick<ReturnType<typeof useFormatter>, "number">;

export const CURRENCY = "EUR";

export function formatCents(format: Formatter, cents: number): string {
  return format.number(cents / 100, { style: "currency", currency: CURRENCY });
}
