import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { checkCronAuthorization } from "@/lib/retention";
import { withCronLock } from "@/server/cron-lock";
import { runRetention } from "@/server/retention";

/**
 * Scheduled purge of personal data past its retention period (src/server/retention.ts).
 * Called by any scheduler: POST with `Authorization: Bearer <CRON_SECRET>`, `?dryRun=1` to
 * only count. No CRON_SECRET configured: 503, the route is off. POST handlers are never
 * cached; the response says so to any proxy in between.
 */
export async function POST(request: NextRequest) {
  const auth = checkCronAuthorization(request.headers.get("authorization"), env.CRON_SECRET);
  if (auth === "unconfigured") return new Response(null, { status: 503 });
  if (auth === "unauthorized") return new Response(null, { status: 401 });

  const dryRun = request.nextUrl.searchParams.get("dryRun") === "1";
  // One run at a time: a second call while one runs returns at once.
  const report = await withCronLock("purge", () => runRetention(new Date(), { dryRun }));
  return Response.json(report ?? { skipped: "alreadyRunning" }, {
    headers: { "Cache-Control": "no-store" },
  });
}
