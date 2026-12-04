import "server-only";

/**
 * Counts attempts per key (an IP address) in a sliding window, in memory: one server instance,
 * nothing stored. For Server Actions, which Better Auth's own limits do not cover.
 */
const hits = new Map<string, number[]>();

export function allowAttempt(key: string, max: number, windowMs: number, now = Date.now()) {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  // Keeps the map small: old keys go once their window is over.
  if (hits.size > 5000)
    for (const [k, v] of hits) if (now - v[v.length - 1] >= windowMs) hits.delete(k);
  return true;
}

/** Client address as Caddy forwards it (it overwrites what the browser sends). */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
