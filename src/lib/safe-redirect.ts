/**
 * Returns `next` only if it is a same-site path, otherwise `fallback`.
 * Prevents open redirects through ?next=https://evil.example.
 */
export function safeRedirectPath(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  return next;
}
