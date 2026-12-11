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

/**
 * The query of the same page in another language (language switcher). A `next` path, where the
 * sign-in page sends the person afterwards, follows the language chosen: switching to English on
 * /fr/sign-in?next=/fr/account leads to /en/account, not back to French.
 */
export function queryInLocale(query: string, locale: string, locales: readonly string[]): string {
  const params = new URLSearchParams(query);
  const next = params.get("next");
  const prefix = next?.match(/^\/([a-z]{2})(?=[/?#]|$)/)?.[1];
  if (!next || !prefix || prefix === locale || !locales.includes(prefix)) return query;
  params.set("next", `/${locale}${next.slice(prefix.length + 1)}`);
  return params.toString();
}
