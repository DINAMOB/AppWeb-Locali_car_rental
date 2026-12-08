import "server-only";
import { createSign } from "node:crypto";
import { env } from "@/lib/env";
import {
  LOCALI_MARK,
  inGoogleWindow,
  planGoogleSync,
  toGoogleEvent,
  type GoogleEvent,
} from "@/lib/google-calendar-sync";
import { prisma } from "@/lib/prisma";
import { fleetCalendarEvents, fleetCalendarWindow } from "./agenda";

// Fleet calendar written into the agency's Google Calendar through its API, a few seconds after a
// change (the "Add from URL" feed is read by Google only every few hours). A service account,
// shared on that calendar, writes the same events as the feed: never a customer name, phone or
// note. Only events the site wrote (marked) are updated or deleted; staff's own stay untouched.

const API = "https://www.googleapis.com/calendar/v3/calendars";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
/** Events, and the calendar's sharing (D43: staff added from /admin/calendar). */
const SCOPE = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.acls",
].join(" ");
/** How often the server looks for a change (one cheap query on the "live_version" sequence). */
const CHECK_MS = 10_000;
/** Written again at least this often, for what moves with time alone (servicing shown today). */
const FULL_SYNC_MS = 60 * 60_000;
/** After an error (Google down, rights removed): wait before trying again. */
const RETRY_MS = 5 * 60_000;

type Config = { calendarId: string; email: string; key: string };

function config(): Config | null {
  const { GOOGLE_CALENDAR_ID, GOOGLE_CALENDAR_CLIENT_EMAIL, GOOGLE_CALENDAR_PRIVATE_KEY } = env;
  return GOOGLE_CALENDAR_ID && GOOGLE_CALENDAR_CLIENT_EMAIL && GOOGLE_CALENDAR_PRIVATE_KEY
    ? {
        calendarId: GOOGLE_CALENDAR_ID,
        email: GOOGLE_CALENDAR_CLIENT_EMAIL,
        key: GOOGLE_CALENDAR_PRIVATE_KEY,
      }
    : null;
}

export const googleCalendarConfigured = () => config() !== null;

const base64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

let cachedToken: { value: string; expiresAt: number } | null = null;

/** OAuth token of the service account (signed JWT, RFC 7523), kept until shortly before expiry. */
async function accessToken({ email, key }: Config): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(
    JSON.stringify({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }),
  )}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(key);
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${base64url(signature)}`,
    }),
  });
  if (!response.ok) throw new Error(`Google token: HTTP ${response.status}`);
  const body = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return cachedToken.value;
}

async function call(cfg: Config, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}/${encodeURIComponent(cfg.calendarId)}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${await accessToken(cfg)}`,
      "Content-Type": "application/json",
    },
  });
}

async function check(response: Response, what: string): Promise<Response> {
  if (!response.ok) throw new Error(`Google Calendar ${what}: HTTP ${response.status}`);
  return response;
}

type Item = GoogleEvent & { status?: string };

/** Events the site wrote earlier, over the window. */
async function listMarked(cfg: Config, from: Date, to: Date): Promise<GoogleEvent[]> {
  const found: GoogleEvent[] = [];
  let pageToken: string | undefined;
  do {
    const query = new URLSearchParams({
      privateExtendedProperty: `${LOCALI_MARK}=1`,
      timeMin: from.toISOString(),
      timeMax: to.toISOString(),
      singleEvents: "true",
      maxResults: "2500",
      ...(pageToken ? { pageToken } : {}),
    });
    const response = await check(await call(cfg, `/events?${query}`), "list");
    const body = (await response.json()) as { items?: Item[]; nextPageToken?: string };
    for (const { id, summary, description, start, end, status } of body.items ?? []) {
      if (status !== "cancelled") found.push({ id, summary, description, start, end });
    }
    pageToken = body.nextPageToken;
  } while (pageToken);
  return found;
}

/** Updates the event, or creates it (an event deleted earlier keeps its id: updating restores it). */
async function write(cfg: Config, event: GoogleEvent): Promise<void> {
  const body = JSON.stringify({
    ...event,
    status: "confirmed",
    extendedProperties: { private: { [LOCALI_MARK]: "1" } },
  });
  const updated = await call(cfg, `/events/${event.id}`, { method: "PUT", body });
  if (updated.status !== 404) {
    await check(updated, "update");
    return;
  }
  await check(await call(cfg, "/events", { method: "POST", body }), "insert");
}

async function remove(cfg: Config, id: string): Promise<void> {
  const response = await call(cfg, `/events/${id}`, { method: "DELETE" });
  if (response.status !== 404 && response.status !== 410) await check(response, "delete");
}

/**
 * Brings the Google Calendar in line with the fleet calendar: writes what is new or changed,
 * deletes what the site no longer lists (cancelled booking, moved date). Null when not set up.
 */
export async function syncGoogleCalendar(
  now: Date,
): Promise<{ written: number; removed: number } | null> {
  const cfg = config();
  if (!cfg) return null;
  const { from, to } = fleetCalendarWindow(now);
  const [{ events }, existing] = await Promise.all([
    fleetCalendarEvents(now),
    listMarked(cfg, from, to),
  ]);
  const wanted = events.filter((e) => inGoogleWindow(e, from, to)).map(toGoogleEvent);
  const plan = planGoogleSync(wanted, existing);
  // One at a time: Google limits the number of writes per second.
  for (const event of plan.write) await write(cfg, event);
  for (const id of plan.remove) await remove(cfg, id);
  return { written: plan.write.length, removed: plan.remove.length };
}

type SyncState = {
  started: boolean;
  running: boolean;
  version: string | null;
  lastSyncAt: Date | null;
  failedAt: Date | null;
};

// Sharing (D43). The service account needs "Make changes and manage sharing" on the calendar;
// with "Make changes to events" only, Google answers 403 and the owner is told so.

export type CalendarRole = "reader" | "writer";
export type CalendarAccess = { ruleId: string; email: string; role: CalendarRole | "owner" };
export type CalendarShareError = "calendarOff" | "calendarForbidden" | "calendarFailed";

type AclItem = { id: string; role: string; scope: { type: string; value?: string } };

/** People the calendar is shared with (accounts only, not the service account itself). */
export async function listCalendarAccess(): Promise<CalendarAccess[] | CalendarShareError> {
  const cfg = config();
  if (!cfg) return "calendarOff";
  try {
    const response = await call(cfg, "/acl");
    if (response.status === 403) return "calendarForbidden";
    await check(response, "acl list");
    const body = (await response.json()) as { items?: AclItem[] };
    return (body.items ?? [])
      .filter(
        (r) =>
          r.scope.type === "user" &&
          r.scope.value &&
          r.scope.value.toLowerCase() !== cfg.email.toLowerCase() &&
          // The calendar is listed as its own owner (…@group.calendar.google.com): not a person.
          r.scope.value.toLowerCase() !== cfg.calendarId.toLowerCase() &&
          !r.scope.value.toLowerCase().endsWith("@group.calendar.google.com") &&
          (r.role === "reader" || r.role === "writer" || r.role === "owner"),
      )
      .map((r) => ({
        ruleId: r.id,
        email: r.scope.value!.toLowerCase(),
        role: r.role as CalendarAccess["role"],
      }));
  } catch (error) {
    console.error("[google-calendar] acl list", error);
    return "calendarFailed";
  }
}

/** Shares the calendar with a Google account; Google emails them the invitation. */
export async function shareCalendar(
  email: string,
  role: CalendarRole,
): Promise<CalendarShareError | null> {
  const cfg = config();
  if (!cfg) return "calendarOff";
  try {
    const response = await call(cfg, "/acl?sendNotifications=true", {
      method: "POST",
      body: JSON.stringify({ role, scope: { type: "user", value: email } }),
    });
    if (response.status === 403) return "calendarForbidden";
    await check(response, "acl insert");
    return null;
  } catch (error) {
    console.error("[google-calendar] acl insert", error);
    return "calendarFailed";
  }
}

/** Withdraws an access; never the calendar owner's. */
export async function unshareCalendar(ruleId: string): Promise<CalendarShareError | null> {
  const cfg = config();
  if (!cfg) return "calendarOff";
  try {
    const response = await call(cfg, `/acl/${encodeURIComponent(ruleId)}`, { method: "DELETE" });
    if (response.status === 403) return "calendarForbidden";
    if (response.status !== 404 && response.status !== 410) await check(response, "acl delete");
    return null;
  } catch (error) {
    console.error("[google-calendar] acl delete", error);
    return "calendarFailed";
  }
}

// On globalThis: one watcher per server process, even after a hot reload in development.
const state = ((globalThis as { googleCalendarSync?: SyncState }).googleCalendarSync ??= {
  started: false,
  running: false,
  version: null,
  lastSyncAt: null,
  failedAt: null,
});

/** For the back office: when the calendar was last written, and whether the last try failed. */
export function googleCalendarStatus(): { lastSyncAt: Date | null; failing: boolean } {
  return {
    lastSyncAt: state.lastSyncAt,
    failing: state.failedAt !== null && state.failedAt > (state.lastSyncAt ?? new Date(0)),
  };
}

async function tick(): Promise<void> {
  if (state.running) return;
  const now = Date.now();
  if (state.failedAt && now - state.failedAt.getTime() < RETRY_MS) return;
  state.running = true;
  try {
    // "live_version" moves with every write to a booking, vehicle or appointment (migration
    // 20261119200000_live_version): read before the sync, so a change made meanwhile runs it again.
    const [row] = await prisma.$queryRaw<{ last_value: bigint }[]>`
      SELECT last_value FROM "live_version"`;
    const version = String(row?.last_value ?? 0);
    const due = !state.lastSyncAt || now - state.lastSyncAt.getTime() >= FULL_SYNC_MS;
    if (version === state.version && !due) return;
    await syncGoogleCalendar(new Date());
    state.version = version;
    state.lastSyncAt = new Date();
    state.failedAt = null;
  } catch (e) {
    state.failedAt = new Date();
    console.error("[google-calendar] sync failed:", e instanceof Error ? e.message : e);
  } finally {
    state.running = false;
  }
}

/** Started once by src/instrumentation.ts. Does nothing when the calendar is not set up. */
export function startGoogleCalendarSync(): void {
  if (state.started || !config()) return;
  state.started = true;
  setInterval(() => void tick(), CHECK_MS).unref();
  void tick();
}
