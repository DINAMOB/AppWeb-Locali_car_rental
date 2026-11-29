"use server";

import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { deletePushSubscription, savePushSubscription } from "@/server/staff-alerts";

// What the browser's PushSubscription.toJSON() gives: a https endpoint of the push service and
// two base64url keys. Anything else is refused.
// The server POSTs to the endpoint: only the push services of the browser makers, never another
// host (an internal address would turn the alerts into requests from the server).
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^([a-z0-9-]+\.)?push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];
const pushEndpoint = z
  .url()
  .max(1000)
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && PUSH_HOSTS.some((h) => h.test(url.hostname));
  });

const subscription = z.object({
  endpoint: pushEndpoint,
  keys: z.object({
    p256dh: z.string().min(20).max(200),
    auth: z.string().min(8).max(100),
  }),
});

/** Staff who take bookings turn alerts on for this browser (D39). */
export async function subscribePushAction(raw: unknown): Promise<{ ok: boolean }> {
  const { user } = await requireAdmin("BOOKINGS");
  const parsed = subscription.safeParse(raw);
  if (!parsed.success) return { ok: false };
  await savePushSubscription(user.id, {
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
  });
  return { ok: true };
}

/** Only the staff member's own subscription can be removed (filtered by the session's id). */
export async function unsubscribePushAction(endpoint: unknown): Promise<{ ok: boolean }> {
  const { user } = await requireAdmin("BOOKINGS");
  if (typeof endpoint !== "string" || endpoint.length > 1000) return { ok: false };
  await deletePushSubscription(user.id, endpoint);
  return { ok: true };
}
