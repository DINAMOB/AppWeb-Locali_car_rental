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
  // Always reachable: the unsubscribe link of an offer email (L34-5 CPCE) and the legal pages a
  // customer must be able to read at any time (notice, rental terms, privacy policy).
  "unsubscribe",
  "legal",
  "terms",
  "privacy",
]);

/**
 * Pages open inside a closed section: the account security page, where an admin must set up
 * two-step verification before reaching the back office (requireAdmin), and changes a password.
 */
const OPEN_SUBPAGES: ReadonlySet<string> = new Set(["account/security"]);

/**
 * True when this page is replaced by the maintenance page. `section`: segment after the locale,
 * `page`: the one after it.
 */
export const closedForMaintenance = (section: string | undefined, page?: string) =>
  !OPEN_DURING_MAINTENANCE.has(section ?? "") && !OPEN_SUBPAGES.has(`${section}/${page}`);

/** The proxy reads the switch at most this often (one database query per period, not per page). */
export const MAINTENANCE_CHECK_MS = 10_000;
