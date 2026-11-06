// Payment taken on site by staff. Pure: Server Actions, forms and tests.
// Values are translation keys (messages/*.json, Admin.payment.method, Invoice.paymentMethod).

export const COUNTER_PAYMENT_METHODS = ["CARD", "CASH", "CHECK", "TRANSFER"] as const;
export type CounterPaymentMethod = (typeof COUNTER_PAYMENT_METHODS)[number];

/** Every way a payment is recorded: on site, or online by card (Stripe). */
export type PaymentMethod = CounterPaymentMethod | "ONLINE";

export function isCounterPaymentMethod(value: unknown): value is CounterPaymentMethod {
  return (COUNTER_PAYMENT_METHODS as readonly unknown[]).includes(value);
}
