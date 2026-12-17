import { env } from "@/lib/env";
import { checkCronAuthorization } from "@/lib/retention";
import { expireStaleBookings } from "@/server/bookings";
import { runScheduledDeletions } from "@/server/account-deletion";
import { purgeStaleDrafts } from "@/server/booking-drafts";
import { cronStep, withCronLock } from "@/server/cron-lock";
import { sendDepositReminders } from "@/server/deposits";
import { pingMonitor, reportHasError } from "@/server/monitor-ping";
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
  // One run at a time (a slow run, a manual call): a second one returns at once. The steps catch
  // their own errors: what throws here is the lock (database unreachable), reported as a failure
  // at once rather than by the missing heartbeat only.
  const report = await withCronLock("bookings", async () => ({
    // Each step on its own: an error is logged and the next steps still run.
    released: await cronStep("expireStaleBookings", () => expireStaleBookings(now)),
    reminded: await cronStep("sendDepositReminders", () => sendDepositReminders(now)),
    // Contracts still not signed two hours after the booking: staff reminded once (D39).
    signReminders: await cronStep("sendSignReminders", () => sendSignReminders(now)),
    // Accounts whose 48 h warning is over (src/server/account-deletion.ts).
    accounts: await cronStep("runScheduledDeletions", () => runScheduledDeletions(now)),
    // Agency drafts not saved again for 30 days (D55).
    drafts: await cronStep("purgeStaleDrafts", () => purgeStaleDrafts(now)),
  })).catch(async (e: unknown) => {
    console.error("[cron] bookings lock failed:", e instanceof Error ? e.message : e);
    await pingMonitor(env.CRON_BOOKINGS_PING_URL, false);
    return "lockFailed" as const;
  });
  if (report === "lockFailed") return new Response(null, { status: 500 });
  // Heartbeat to the external monitor (CRON_BOOKINGS_PING_URL): /fail when a step failed. None
  // when another run holds the lock (that run pings). Never makes the task fail.
  if (report) await pingMonitor(env.CRON_BOOKINGS_PING_URL, !reportHasError(report));
  return Response.json(report ?? { skipped: "alreadyRunning" }, {
    headers: { "Cache-Control": "no-store" },
  });
}
