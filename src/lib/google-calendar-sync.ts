// Fleet calendar written into Google Calendar through its API (src/server/google-calendar.ts):
// what to send and what changed. Pure, no network.

import { createHash } from "node:crypto";
import type { CalendarEvent } from "@/lib/ical";

/** Agency time zone, given to Google with every timed event. */
const TIME_ZONE = "Indian/Reunion";

/** Marks the events the site wrote, so that staff's own events in the calendar are never touched. */
export const LOCALI_MARK = "locali";

type GoogleTime = { dateTime: string; timeZone?: string } | { date: string };

/** The part of a Google Calendar event the site writes and compares. */
export type GoogleEvent = {
  id: string;
  summary: string;
  description?: string;
  start: GoogleTime;
  end: GoogleTime;
};

/**
 * Google event id from the iCalendar UID: the same event keeps the same id from one sync to the
 * next. Google accepts 5 to 1024 characters among 0-9 and a-v; hexadecimal fits.
 */
export function googleEventId(uid: string): string {
  return createHash("sha256").update(uid).digest("hex").slice(0, 40);
}

const nextDay = (day: string) => new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

export function toGoogleEvent(event: CalendarEvent): GoogleEvent {
  const times =
    "day" in event
      ? { start: { date: event.day }, end: { date: nextDay(event.day) } }
      : {
          start: { dateTime: event.start.toISOString(), timeZone: TIME_ZONE },
          end: { dateTime: event.end.toISOString(), timeZone: TIME_ZONE },
        };
  return {
    id: googleEventId(event.uid),
    summary: event.summary,
    ...(event.url ? { description: event.url } : {}),
    ...times,
  };
}

/**
 * Events that Google returns when asked for the window [from, to): the ones that overlap it. Only
 * these are compared, otherwise an event just outside would be written again at every sync.
 */
export function inGoogleWindow(event: CalendarEvent, from: Date, to: Date): boolean {
  const [start, end] =
    "day" in event
      ? [Date.parse(event.day) - 4 * 3_600_000, Date.parse(nextDay(event.day)) - 4 * 3_600_000]
      : [event.start.getTime(), event.end.getTime()];
  return end > from.getTime() && start < to.getTime();
}

/** Google answers "+04:00" where the site sent "Z": compared as instants. */
const timeKey = (time: GoogleTime) =>
  "date" in time ? `d:${time.date}` : `t:${Date.parse(time.dateTime)}`;

function same(a: GoogleEvent, b: GoogleEvent): boolean {
  return (
    a.summary === b.summary &&
    (a.description ?? "") === (b.description ?? "") &&
    timeKey(a.start) === timeKey(b.start) &&
    timeKey(a.end) === timeKey(b.end)
  );
}

/**
 * What to write and what to delete so that Google holds exactly `wanted`. `existing` is the list
 * of events the site wrote earlier (marked), read from Google over the same window.
 */
export function planGoogleSync(
  wanted: GoogleEvent[],
  existing: GoogleEvent[],
): { write: GoogleEvent[]; remove: string[] } {
  const current = new Map(existing.map((e) => [e.id, e]));
  const wantedIds = new Set(wanted.map((e) => e.id));
  return {
    write: wanted.filter((e) => {
      const there = current.get(e.id);
      return !there || !same(e, there);
    }),
    remove: existing.filter((e) => !wantedIds.has(e.id)).map((e) => e.id),
  };
}
