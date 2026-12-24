// Email wording staff may change (/admin/emails). The defaults live in messages/<locale>.json under
// "Email"; a change replaces one key for one language (src/server/email-texts.ts). Pure: shared by
// the page, the Server Actions and the tests.

/** Emails customers receive, grouped as on the admin page. Internal ones (problem reports) are not listed. */
export const EMAIL_GROUPS = {
  account: [
    "verifyEmail",
    "accountSetup",
    "resetPassword",
    "passwordChanged",
    "changeEmailConfirm",
    "verifyNewEmail",
    "twoFactorCode",
    "accountDeletionScheduled",
    "accountDeletedByAgency",
    "accountDeleted",
  ],
  bookings: [
    "guestBookingConfirm",
    "bookingLinkConfirm",
    "bookingReceived",
    "nightBookingApproved",
    "nightBookingDeclined",
    "bookingConfirmed",
    "contractToSign",
    "contractSigned",
    "customerInvoice",
    "depositReminder",
    "depositReminderLast",
    "depositReminderCounter",
    "extensionApproved",
    "extensionRejected",
  ],
  offers: ["discountOffer"],
  partner: ["partnerInvoice"],
} as const;

export type EmailGroup = keyof typeof EMAIL_GROUPS;
export type EmailKind = (typeof EMAIL_GROUPS)[EmailGroup][number];
/** Sentences several emails share (footer, reason line…): edited on their own page. */
export const COMMON_EMAIL_PAGE = "common";
export type EmailPage = EmailKind | typeof COMMON_EMAIL_PAGE;

export const EMAIL_KINDS: readonly EmailKind[] = Object.values(EMAIL_GROUPS).flat();

export const isEmailPage = (v: unknown): v is EmailPage =>
  v === COMMON_EMAIL_PAGE || (EMAIL_KINDS as readonly unknown[]).includes(v);

/** A text longer than this is a mistake (the longest default is a few hundred characters). */
export const MAX_EMAIL_TEXT = 2000;

type Tree = { [key: string]: string | Tree };

/**
 * The editable keys of one page, with their default text: "verifyEmail.subject"… for an email,
 * the top-level sentences ("footer", "reasonLine"…) for the common page.
 */
export function emailPageKeys(email: Tree, page: EmailPage): { key: string; text: string }[] {
  if (page === COMMON_EMAIL_PAGE) {
    return Object.entries(email)
      .filter((e): e is [string, string] => typeof e[1] === "string")
      .map(([key, text]) => ({ key, text }));
  }
  const node = email[page];
  if (!node || typeof node === "string") return [];
  return Object.entries(node)
    .filter((e): e is [string, string] => typeof e[1] === "string")
    .map(([field, text]) => ({ key: `${page}.${field}`, text }));
}

/**
 * Names of the values a text inserts: "{name}", "{days, plural, …}" give name and days. The
 * "#" of a plural and the words inside its branches are not values.
 */
export function emailPlaceholders(text: string): string[] {
  const names = new Set<string>();
  for (const m of text.matchAll(/\{\s*([A-Za-z_]\w*)\s*[,}]/g)) names.add(m[1]);
  return [...names].sort();
}

/**
 * Parts every email builds the same way (src/server/email-templates.ts, build()): they all get
 * the same values, so one of them may use a value another one uses. The recipient's name is
 * always given. Other parts (dates, total…) get only their own values.
 */
const SHARED_PARTS = ["subject", "title", "body", "note", "button"];

/** Values a key of a page may insert, from the default texts of that page. */
export function allowedEmailValues(page: EmailPage, key: string, defaults: Map<string, string>) {
  const own = emailPlaceholders(defaults.get(key) ?? "");
  const part = key.split(".")[1];
  if (page === COMMON_EMAIL_PAGE || !SHARED_PARTS.includes(part)) return own;
  const shared = new Set(["name", ...own]);
  for (const p of SHARED_PARTS) {
    for (const v of emailPlaceholders(defaults.get(`${page}.${p}`) ?? "")) shared.add(v);
  }
  return [...shared].sort();
}

export type EmailTextError = "empty" | "tooLong" | "unknownValue" | "missingValue";

/**
 * Values a changed text must keep: without them the email loses what the law or the feature
 * needs (the unsubscribe link of a commercial email, L34-5 CPCE; the sign-in code; the seller,
 * mediator and cancellation terms of the order confirmation, L221-13 and L612-1).
 */
export const REQUIRED_EMAIL_VALUES: Readonly<Record<string, readonly string[]>> = {
  "discountOffer.unsubscribe": ["url"],
  "discountOffer.code": ["code"],
  "twoFactorCode.body": ["code"],
  "bookingReceived.seller": ["seller"],
  "bookingReceived.mediator": ["mediator"],
  "bookingReceived.cancellation": ["hours", "percent"],
  "bookingReceived.terms": ["version"],
};

/** The values a key of an email must keep (none for most texts). */
export const requiredEmailValues = (key: string): readonly string[] =>
  REQUIRED_EMAIL_VALUES[key] ?? [];

/**
 * A changed text may drop values (the sentence no longer says the date) but never add one the
 * email does not provide: it would print as an empty gap or break the message. The values of
 * `requiredValues` stay (REQUIRED_EMAIL_VALUES).
 */
export function checkEmailText(
  text: string,
  allowedValues: string[],
  requiredValues: readonly string[] = [],
): { ok: true } | { ok: false; error: EmailTextError; values?: string[] } {
  const value = text.trim();
  if (!value) return { ok: false, error: "empty" };
  if (value.length > MAX_EMAIL_TEXT) return { ok: false, error: "tooLong" };
  const allowed = new Set(allowedValues);
  const used = emailPlaceholders(value);
  const unknown = used.filter((p) => !allowed.has(p));
  if (unknown.length > 0) return { ok: false, error: "unknownValue", values: unknown };
  const missing = requiredValues.filter((p) => !used.includes(p));
  return missing.length > 0 ? { ok: false, error: "missingValue", values: missing } : { ok: true };
}

/** Defaults with the changed keys put in their place ("verifyEmail.subject" → Email.verifyEmail.subject). */
export function mergeEmailTexts<T extends Tree>(email: T, changes: Record<string, string>): T {
  const out: Tree = { ...email };
  for (const [key, value] of Object.entries(changes)) {
    const [first, second] = key.split(".");
    if (second === undefined) {
      if (typeof out[first] === "string") out[first] = value;
    } else {
      const node = out[first];
      if (node && typeof node !== "string" && typeof node[second] === "string") {
        out[first] = { ...node, [second]: value };
      }
    }
  }
  return out as T;
}
