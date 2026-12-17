import "server-only";

// Heartbeat of a scheduled task to an external monitor (docs/deploy-ovh.md §7 bis). Healthchecks
// format: GET <url> = the run went well, GET <url>/fail = it ran with an error. No call at all
// for longer than the schedule = the monitor alerts. Never makes the task fail: a monitor that is
// down only loses one heartbeat.

const PING_TIMEOUT_MS = 5000;

/** The address to call: `url` on success, `url/fail` on failure (trailing slash tolerated). */
export function monitorPingUrl(url: string, ok: boolean): string {
  return ok ? url : `${url.replace(/\/+$/, "")}/fail`;
}

/** Calls the monitor, if configured. Resolves in every case, at most after 5 s. */
export async function pingMonitor(url: string | undefined, ok: boolean): Promise<void> {
  if (!url) return;
  try {
    const response = await fetch(monitorPingUrl(url, ok), {
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) console.error(`[monitor] ping answered ${response.status}`);
  } catch (e) {
    console.error("[monitor] ping failed:", e instanceof Error ? e.message : e);
  }
}

/** True when one step of a cron report failed (cronStep returns `{ error: true }`). */
export function reportHasError(report: Record<string, unknown>): boolean {
  return Object.values(report).some(
    (value) =>
      typeof value === "object" && value !== null && (value as { error?: unknown }).error === true,
  );
}
