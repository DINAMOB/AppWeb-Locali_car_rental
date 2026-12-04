/**
 * A person's name only: it goes into Locali emails sent to the address typed. Never a link, an
 * address or a phone number someone could slip into a "Locali" email to a stranger (phishing).
 */
export function isPlainPersonName(name: string): boolean {
  const n = name.trim();
  return n.length >= 2 && n.length <= 80 && !/https?:|www\.|@|\.[a-z]{2,}\b|\d{4,}/i.test(n);
}

/**
 * First name and last name are typed apart (meeting of 2026-12-04: a single "full name" box got
 * the last name only) and kept as one name, "First Last", the account's display name.
 */
export const FIRST_NAME_FIELD = "firstName";
export const LAST_NAME_FIELD = "lastName";

export function joinPersonName(firstName: string, lastName: string): string {
  const first = firstName.trim();
  const last = lastName.trim();
  return first && last ? `${first} ${last}`.replace(/\s+/g, " ") : "";
}
