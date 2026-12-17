/**
 * Client address from an X-Forwarded-For value. Each proxy appends the address it received the
 * request from, so only the right end of the list is written by our own proxies: the leftmost
 * entries come from the browser and can be forged. With `trustedHops` proxies in front of the
 * app (1 = Caddy, which overwrites the header, or Cloud Run, which appends to it), the client is
 * the `trustedHops`-th address from the right. 0 hops = no proxy: the header is not trusted.
 */
export function forwardedClientIp(value: string | null, trustedHops: number): string | null {
  if (!value || trustedHops < 1) return null;
  const hops = value
    .split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
  return hops.length >= trustedHops ? hops[hops.length - trustedHops] : null;
}
