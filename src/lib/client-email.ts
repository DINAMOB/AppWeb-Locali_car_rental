// Customers without an email address (paper bookings, decision D28). An account needs a unique
// address: theirs is a placeholder in the reserved .invalid domain, which no mail server accepts,
// like the archived accounts (deleted-…@deleted.invalid). sendEmail skips every .invalid address.

const NO_EMAIL_DOMAIN = "sans-email.invalid";

/** Placeholder address of a customer who gave none; unique thanks to the account id. */
export const noEmailAddress = (id: string) => `client-${id}@${NO_EMAIL_DOMAIN}`;

/**
 * The one customer file the rentals already under way are recorded under (D28, owner request
 * 2026-12-24): car and dates only, no customer to find or create.
 */
export const PAPER_RENTALS_EMAIL = `contrat-papier@${NO_EMAIL_DOMAIN}`;

/** False for a placeholder (no email given) or an archived account: nothing can be sent there. */
export function hasRealEmail(email: string): boolean {
  return !/\.invalid$/i.test(email.trim());
}
