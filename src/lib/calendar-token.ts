// The fleet calendar feed is fetched by Google, which cannot sign in: its address is the secret.
// Derived from CALENDAR_FEED_SECRET, so changing that variable cuts off a leaked address without
// touching anything else. Pure: the secret comes from the caller.

import { createHmac, timingSafeEqual } from "node:crypto";

export function calendarFeedToken(secret: string): string {
  return createHmac("sha256", secret).update("fleet-calendar-feed").digest("base64url");
}

export function isValidCalendarFeedToken(token: string, secret: string): boolean {
  const expected = Buffer.from(calendarFeedToken(secret));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
