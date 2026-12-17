import "server-only";
import { forwardedClientIp } from "@/lib/client-ip";
import { env } from "@/lib/env";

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

/** Whether `key` used up its attempts (same window as allowAttempt), without counting one. */
export function isRateLimited(key: string, max: number, windowMs: number, now = Date.now()) {
  return (hits.get(key) ?? []).filter((t) => now - t < windowMs).length >= max;
}

/**
 * Client address written by our own proxies (TRUSTED_PROXY_HOPS), never the part of
 * X-Forwarded-For the browser can choose. "unknown" when there is none to trust.
 */
export function clientIp(headers: Headers): string {
  return forwardedClientIp(headers.get("x-forwarded-for"), env.TRUSTED_PROXY_HOPS) ?? "unknown";
}
