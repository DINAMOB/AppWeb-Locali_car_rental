// Links that open one document without signing in (D34): the contract a customer signs from the
// email, the invoice the after-sales partner receives. Signed with the app secret so an id alone
// opens nothing; one purpose per link, so a contract link never opens an invoice. They do not
// expire: the page itself decides what is still possible (a contract signs only while the
// booking is open). Pure: the secret comes from the caller.

import { createHmac, timingSafeEqual } from "node:crypto";

export type DocumentPurpose =
  | "contract-sign"
  | "partner-invoice"
  | "customer-invoice"
  /** The partner order form scanned with a courtesy booking, shown with the partner invoice. */
  | "partner-order"
  /** A booking made without signing in, confirmed by its link (D37). */
  | "booking-confirm"
  /** The "booking received" page shown right after a guest order: what was ordered. */
  | "booking-received";

export function documentToken(purpose: DocumentPurpose, id: string, secret: string): string {
  return createHmac("sha256", secret).update(`${purpose}:${id}`).digest("base64url");
}

export function isValidDocumentToken(
  purpose: DocumentPurpose,
  id: string,
  token: string | undefined,
  secret: string,
): boolean {
  if (!token) return false;
  const expected = Buffer.from(documentToken(purpose, id, secret));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
