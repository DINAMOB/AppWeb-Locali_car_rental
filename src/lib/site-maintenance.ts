// Maintenance mode (switched by a developer account in /developer). Pure: the proxy and tests.
// During maintenance visitors and customers see /maintenance, and their forms (bookings…) are
// refused, since Server Actions post to the page URL. Staff keep the back office and the pages
// to sign in. API routes are not concerned: the proxy does not run on them (auth, Stripe
// webhook, cron keep working).

/** First path segment after the locale that stays open during maintenance. */
export const OPEN_DURING_MAINTENANCE: ReadonlySet<string> = new Set([
  "admin",
  "developer",
  "maintenance",
  "sign-in",
  "two-factor",
  "forgot-password",
  "reset-password",
]);

/** True when this page is replaced by the maintenance page. `section`: segment after the locale. */
export const closedForMaintenance = (section: string | undefined) =>
  !OPEN_DURING_MAINTENANCE.has(section ?? "");

/** The proxy reads the switch at most this often (one database query per period, not per page). */
export const MAINTENANCE_CHECK_MS = 10_000;
