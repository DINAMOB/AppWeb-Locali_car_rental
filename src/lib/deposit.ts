// Deposit of a booking: held on the customer's card online (Stripe, never charged unless staff
// keeps part of it), or taken at the counter when staff allows it. Pure: pages, actions and tests.

import type Stripe from "stripe";
import { CURRENCY } from "./money";

export type DepositStatus = "NONE" | "ON_SITE" | "HELD" | "RELEASED" | "CAPTURED";

/** A card hold only lasts about 7 days: placed earlier, it could lapse before the pick-up. */
export const DEPOSIT_HOLD_DAYS_BEFORE_START = 5;

const DAY_MS = 86_400_000;

/** Handover needs this: held online, kept in part, or staff takes it at the counter. */
export const isDepositSecured = (status: DepositStatus) =>
  status === "HELD" || status === "ON_SITE" || status === "CAPTURED";

export const depositHoldOpensAt = (booking: { startAt: Date }) =>
  new Date(booking.startAt.getTime() - DEPOSIT_HOLD_DAYS_BEFORE_START * DAY_MS);

type HoldableBooking = {
  status: string;
  depositStatus: DepositStatus;
  startAt: Date;
  endAt: Date;
};

/** Still to secure, on a booking that is still going to happen. */
export const needsDeposit = (b: Pick<HoldableBooking, "status" | "depositStatus">) =>
  (b.status === "PENDING" || b.status === "CONFIRMED") &&
  (b.depositStatus === "NONE" || b.depositStatus === "RELEASED");

export const canHoldDepositOnline = (b: HoldableBooking, now: Date) =>
  needsDeposit(b) && now >= depositHoldOpensAt(b) && now < b.endAt;

/**
 * Stripe Checkout in authorisation-only mode. The money is reserved, not taken, until staff
 * captures part of it or releases it. The extended window (30 days for vehicle rental) is asked
 * for when the card and the account allow it; Stripe says how long it got (capture_before).
 */
export function depositCheckoutParams(input: {
  bookingId: string;
  reference: string;
  label: string;
  depositCents: number;
  email: string;
  locale: "fr" | "en";
  successUrl: string;
  cancelUrl: string;
}): Stripe.Checkout.SessionCreateParams {
  const metadata = { bookingId: input.bookingId, reference: input.reference };
  return {
    mode: "payment",
    customer_email: input.email,
    locale: input.locale,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    metadata,
    payment_intent_data: { capture_method: "manual", metadata },
    payment_method_options: { card: { request_extended_authorization: "if_available" } },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: CURRENCY.toLowerCase(),
          unit_amount: input.depositCents,
          product_data: { name: input.label },
        },
      },
    ],
  };
}

/**
 * Stripe Checkout for the extra amount of an extension: charged at once (it is a price, not a
 * deposit). The payment intent carries the extension, which the webhook reads.
 */
export function extensionCheckoutParams(input: {
  bookingId: string;
  extensionId: string;
  reference: string;
  label: string;
  amountCents: number;
  email: string;
  locale: "fr" | "en";
  successUrl: string;
  cancelUrl: string;
}): Stripe.Checkout.SessionCreateParams {
  const metadata = {
    bookingId: input.bookingId,
    extensionId: input.extensionId,
    reference: input.reference,
  };
  return {
    mode: "payment",
    customer_email: input.email,
    locale: input.locale,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    metadata,
    payment_intent_data: { metadata },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: CURRENCY.toLowerCase(),
          unit_amount: input.amountCents,
          product_data: { name: input.label },
        },
      },
    ],
  };
}

/** What a Stripe event says about a card hold; null if it is not one of ours. */
export function holdFromIntent(intent: {
  id: string;
  status: string;
  amount_capturable: number;
  metadata: Record<string, string> | null;
}) {
  const bookingId = intent.metadata?.bookingId;
  if (!bookingId || intent.status !== "requires_capture") return null;
  return { bookingId, intentId: intent.id, amountCents: intent.amount_capturable };
}
