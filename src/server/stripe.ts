import "server-only";
import Stripe from "stripe";
import { env } from "@/lib/env";

let client: Stripe | undefined;

/** Null when no key is set: online deposits are then not offered, the counter still works. */
export function getStripe(): Stripe | null {
  if (!env.STRIPE_SECRET_KEY) return null;
  client ??= new Stripe(env.STRIPE_SECRET_KEY);
  return client;
}

export const isStripeConfigured = () => Boolean(env.STRIPE_SECRET_KEY);
