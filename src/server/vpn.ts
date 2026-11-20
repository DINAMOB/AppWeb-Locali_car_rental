import "server-only";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Requests through the developer VPN (WireGuard on the server, 10.8.0.0/24). Caddy removes this
// header from every request and adds it, with the shared secret, to those coming from the VPN
// only (deploy/Caddyfile). The app is not reachable without Caddy (no published port).
export const VPN_HEADER = "x-locali-vpn";

export const vpnConfigured = () => Boolean(env.VPN_PROXY_SECRET);

/** True when the request came through the developer VPN. */
export function isVpnRequest(headers: Headers): boolean {
  const secret = env.VPN_PROXY_SECRET;
  const got = headers.get(VPN_HEADER);
  if (!secret || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
