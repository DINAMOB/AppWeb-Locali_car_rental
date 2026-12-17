// Log of the emails sent (D60). Pure: what a line holds is decided here, and tested. A line says
// which model went to which address and what happened; never the subject, the body, a link, a
// code or an attachment (a sign-in link or a 2FA code must not outlive the email).

export const EMAIL_STATUSES = ["SENT", "FAILED", "SKIPPED"] as const;
export type EmailLogStatus = (typeof EMAIL_STATUSES)[number];

/** Recipient written for an address that must not stay (deleted account). */
export const ERASED_RECIPIENT = "erased@deleted.invalid";

/**
 * Emails sent once the account is gone (its deletion confirmed): the line keeps that it was
 * sent, not to whom.
 */
const SENT_AFTER_DELETION = new Set(["accountDeleted", "accountDeletedByAgency"]);

export type EmailLogSource = {
  to: string;
  template?: string;
  bookingId?: string;
  userId?: string;
};

export type EmailLogEntry = {
  template: string;
  recipient: string;
  status: EmailLogStatus;
  error: string | null;
  messageId: string | null;
  bookingId: string | null;
  userId: string | null;
};

const MAX_ERROR = 80;

/**
 * Short reason of a failure, safe to keep: the nodemailer code and SMTP status (EAUTH, 550…),
 * never the server's message (it may quote the envelope or the configuration).
 */
export function emailErrorSummary(e: unknown): string {
  if (typeof e === "string") return e.slice(0, MAX_ERROR);
  if (!e || typeof e !== "object") return "error";
  const { code, responseCode, name } = e as {
    code?: unknown;
    responseCode?: unknown;
    name?: unknown;
  };
  const parts = [
    typeof code === "string" && /^[A-Z_]{2,30}$/.test(code) ? code : null,
    typeof responseCode === "number" ? String(responseCode) : null,
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(" ");
  return typeof name === "string" && /^\w{1,40}$/.test(name) ? name : "error";
}

/** The row to write for one attempt: only these fields, whatever else the email holds. */
export function emailLogEntry(
  email: EmailLogSource,
  status: EmailLogStatus,
  result: { error?: string; messageId?: string } = {},
): EmailLogEntry {
  const erased = SENT_AFTER_DELETION.has(email.template ?? "");
  return {
    template: email.template ?? "other",
    recipient: erased ? ERASED_RECIPIENT : email.to.trim().toLowerCase(),
    status,
    error: result.error ? result.error.slice(0, MAX_ERROR) : null,
    // "<random@host>": nothing personal, the way to find the email in the provider's logs.
    messageId: result.messageId?.slice(0, 200) ?? null,
    bookingId: email.bookingId ?? null,
    userId: erased ? null : (email.userId ?? null),
  };
}

export const EMAIL_LOG_PAGE_SIZE = 50;

export type EmailLogFilter = {
  status?: EmailLogStatus;
  template?: string;
  /** Part of the address, any case. */
  recipient?: string;
  /** Id of the last row of the previous page. */
  cursor?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Filters of /admin/audit/emails, read from the URL; anything unexpected is ignored. */
export function parseEmailLogFilter(query: Record<string, string | string[] | undefined>) {
  const one = (k: string) => {
    const v = query[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
  };
  const status = one("status");
  const template = one("template");
  const recipient = one("q").slice(0, 100);
  const cursor = one("cursor");
  const filter: EmailLogFilter = {
    ...((EMAIL_STATUSES as readonly string[]).includes(status) && {
      status: status as EmailLogStatus,
    }),
    ...(/^\w{1,40}$/.test(template) && { template }),
    ...(recipient && { recipient }),
    ...(UUID.test(cursor) && { cursor }),
  };
  return {
    filter,
    values: { status: filter.status ?? "", template: filter.template ?? "", q: recipient },
  };
}

/** Link to a page of the list with the same filters. */
export function emailLogPageHref(
  values: { status: string; template: string; q: string },
  cursor?: string,
): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v) params.set(k, v);
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return qs ? `/admin/audit/emails?${qs}` : "/admin/audit/emails";
}
