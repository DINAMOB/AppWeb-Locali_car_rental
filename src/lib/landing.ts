// Where a sign-in lands (sign-in and two-factor forms). Pure: no server code reaches the browser.

import { isAdmin, isDeveloper } from "../server/roles";

/**
 * Where a sign-in without ?next= lands: the back office for staff, the developer space for the
 * developer, the customer area for everyone else. `user` is the sign-in answer's user, if any.
 */
export function homePath(locale: string, user: unknown): string {
  const role = (user as { role?: unknown } | null | undefined)?.role;
  const who = { role: typeof role === "string" ? role : null };
  if (isDeveloper(who)) return `/${locale}/developer`;
  return `/${locale}${isAdmin(who) ? "/admin" : "/account"}`;
}

/**
 * Where a sign-in lands. Staff always go to their space (owner request): a page asked for counts
 * only inside the back office or the developer space, never the public site they signed in
 * from. Customers go back to the page asked for, else their area. Same-site paths only: the
 * caller passed `requested` through safeRedirectPath.
 */
export function landingPath(requested: string, locale: string, user: unknown): string {
  const role = (user as { role?: unknown } | null | undefined)?.role;
  const who = { role: typeof role === "string" ? role : null };
  const staff = isAdmin(who) || isDeveloper(who);
  if (!requested) return homePath(locale, user);
  if (!staff) return requested;
  return /^\/[a-z]{2}\/(admin|developer)(\/|\?|$)/.test(requested)
    ? requested
    : homePath(locale, user);
}
