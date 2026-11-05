import type Stripe from "stripe";
import { env } from "@/lib/env";
import { handleStripeEvent } from "@/server/deposits";
import { getStripe } from "@/server/stripe";

/**
 * Stripe tells us here that a deposit is held or was given back. Anyone can post to this address:
 * only the signature, checked against the raw body, proves the event comes from Stripe.
 */
export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return new Response(null, { status: 404 });

  const signature = request.headers.get("stripe-signature");
  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature ?? "", secret);
  } catch {
    return new Response(null, { status: 400 });
  }
  await handleStripeEvent(event, stripe, new Date());
  return Response.json({ received: true });
}
