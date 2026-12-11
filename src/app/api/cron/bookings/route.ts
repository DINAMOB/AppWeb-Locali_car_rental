import { env } from "@/lib/env";
import { checkCronAuthorization } from "@/lib/retention";
import { expireStaleBookings } from "@/server/bookings";
import { runScheduledDeletions } from "@/server/account-deletion";
import { purgeStaleDrafts } from "@/server/booking-drafts";
import { sendDepositReminders } from "@/server/deposits";
import { sendSignReminders } from "@/server/staff-alerts";

/**
 * Releases unconfirmed and lapsed bookings (src/lib/booking-lapse.ts) and sends the deposit
 * reminders (sendDepositReminders), deletes the accounts whose deletion is due, emailing the customers even when nobody opens the site. Pages run the same release before reading availability.
 * POST with `Authorization: Bearer <CRON_SECRET>`; no CRON_SECRET configured: 503.
 */
export async function POST(request: Request) {
  const auth = checkCronAuthorization(request.headers.get("authorization"), env.CRON_SECRET);
  if (auth === "unconfigured") return new Response(null, { status: 503 });
  if (auth === "unauthorized") return new Response(null, { status: 401 });

  const now = new Date();
  const released = await expireStaleBookings(now);
  const reminded = await sendDepositReminders(now);
  // Contracts still not signed two hours after the booking: staff reminded once (D39).
  const signReminders = await sendSignReminders(now);
  // Accounts whose 48 h warning is over (src/server/account-deletion.ts).
  const accounts = await runScheduledDeletions(now);
  // Agency drafts not saved again for 30 days (D55).
  const drafts = await purgeStaleDrafts(now);
  return Response.json(
    { released, reminded, signReminders, accounts, drafts },
    { headers: { "Cache-Control": "no-store" } },
  );
}
