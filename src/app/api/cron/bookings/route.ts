import { env } from "@/lib/env";
import { checkCronAuthorization } from "@/lib/retention";
import { expireStaleBookings } from "@/server/bookings";
import { sendDepositReminders } from "@/server/deposits";

/**
 * Releases unconfirmed and lapsed bookings (src/lib/booking-lapse.ts) and sends the deposit
 * reminders (sendDepositReminders), emailing the customers even when nobody opens the site. Pages run the same release before reading availability.
 * POST with `Authorization: Bearer <CRON_SECRET>`; no CRON_SECRET configured: 503.
 */
export async function POST(request: Request) {
  const auth = checkCronAuthorization(request.headers.get("authorization"), env.CRON_SECRET);
  if (auth === "unconfigured") return new Response(null, { status: 503 });
  if (auth === "unauthorized") return new Response(null, { status: 401 });

  const now = new Date();
  const released = await expireStaleBookings(now);
  const reminded = await sendDepositReminders(now);
  return Response.json({ released, reminded }, { headers: { "Cache-Control": "no-store" } });
}
