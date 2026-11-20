/**
 * Returns `next` only if it is a same-site path, otherwise `fallback`.
 * Prevents open redirects through ?next=https://evil.example.
 */
export function safeRedirectPath(next: string | null | undefined, fallback: string): string {
  // Control characters and backslashes refused anywhere: a browser drops tabs and newlines and
  // reads "\" as "/", so "/\t/evil.example" or "/\\evil.example" would leave the site.
  if (!next || !next.startsWith("/") || /[\x00-\x1f\x7f\\]/.test(next)) return fallback;
  if (next.startsWith("//")) return fallback;
  // Same origin once resolved, whatever the browser makes of it.
  const url = new URL(next, "http://same.invalid");
  return url.origin === "http://same.invalid" ? next : fallback;
}
