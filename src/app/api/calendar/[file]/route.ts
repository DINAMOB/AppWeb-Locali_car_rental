import { isValidCalendarFeedToken } from "@/lib/calendar-token";
import { env } from "@/lib/env";
import { buildFleetCalendar } from "@/server/agenda";

/**
 * Fleet calendar for Google Calendar ("Add from URL"), which cannot sign in: the address holds
 * a token derived from CALENDAR_FEED_SECRET. No secret set, or a wrong token: 404.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/calendar/[file]">) {
  const { file } = await ctx.params;
  const secret = env.CALENDAR_FEED_SECRET;
  const token = file.endsWith(".ics") ? file.slice(0, -4) : null;
  if (!secret || !token || !isValidCalendarFeedToken(token, secret)) {
    return new Response(null, { status: 404 });
  }
  return new Response(await buildFleetCalendar(new Date()), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
