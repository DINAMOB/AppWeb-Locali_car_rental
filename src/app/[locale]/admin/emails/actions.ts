"use server";

import { refresh } from "next/cache";
import { hasLocale } from "next-intl";
import { routing, type Locale } from "@/i18n/routing";
import {
  COMMON_EMAIL_PAGE,
  emailPageKeys,
  EMAIL_KINDS,
  isEmailPage,
  type EmailKind,
  type EmailPage,
  type EmailTextError,
} from "@/lib/email-texts";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { sendEmail } from "@/server/email";
import { buildEmailPreview } from "@/server/email-previews";
import {
  checkEmailPage,
  EMAIL_MESSAGES,
  saveEmailPage,
  withDraftEmailTexts,
} from "@/server/email-texts";
import { getLegalInfo } from "@/server/legal-documents";

// Email wording (/admin/emails): the "Documents juridiques" right, as the order confirmation
// carries the seller details and terms the law requires (docs/email.md).

export type EmailPreview = { subject: string; html: string; text: string };
export type EmailEditorState = {
  error?: EmailTextError | "invalidSyntax" | "invalidForm" | "sendFailed";
  key?: string;
  values?: string[];
  saved?: number;
  sentTo?: string;
};

/** Only the keys of this page, as strings: anything else in the request is ignored. */
function readTexts(page: EmailPage, locale: Locale, texts: unknown): Record<string, string> | null {
  if (!texts || typeof texts !== "object") return null;
  const allowed = emailPageKeys(EMAIL_MESSAGES[locale].Email, page).map((k) => k.key);
  const out: Record<string, string> = {};
  for (const key of allowed) {
    const v = (texts as Record<string, unknown>)[key];
    if (typeof v === "string") out[key] = v;
  }
  return out;
}

/** The email the common page shows: one that uses the shared sentences. */
const previewKind = (page: EmailPage, sample: unknown): EmailKind =>
  page !== COMMON_EMAIL_PAGE
    ? page
    : (EMAIL_KINDS as readonly unknown[]).includes(sample)
      ? (sample as EmailKind)
      : "extensionRejected";

async function draftEmail(
  page: EmailPage,
  locale: Locale,
  texts: Record<string, string>,
  sample?: unknown,
) {
  const seller = await getLegalInfo();
  const now = new Date();
  return withDraftEmailTexts(locale, texts, () =>
    buildEmailPreview(previewKind(page, sample), locale, seller, now),
  );
}

/** What the customer would receive with the wording typed so far (nothing is saved). */
export async function previewEmailAction(
  page: string,
  locale: string,
  texts: unknown,
  sample?: string,
): Promise<{ preview?: EmailPreview } & EmailEditorState> {
  await requireAdmin("LEGAL");
  if (!isEmailPage(page) || !hasLocale(routing.locales, locale)) return { error: "invalidForm" };
  const draft = readTexts(page, locale, texts);
  if (!draft) return { error: "invalidForm" };
  const check = checkEmailPage(page, locale, draft);
  // An invalid text is shown as the default meanwhile; the error says which field.
  const usable = check.ok
    ? draft
    : Object.fromEntries(Object.entries(draft).filter(([k]) => k !== check.key));
  const email = await draftEmail(page, locale, usable, sample);
  return {
    preview: { subject: email.subject, html: email.html, text: email.text },
    ...(check.ok ? {} : { error: check.error, key: check.key, values: check.values }),
  };
}

/** Bound to the page and the language. The texts come as fields named by their key. */
export async function saveEmailTextsAction(
  page: string,
  locale: string,
  prev: EmailEditorState,
  formData: FormData,
): Promise<EmailEditorState> {
  const { user } = await requireAdmin("LEGAL");
  if (!isEmailPage(page) || !hasLocale(routing.locales, locale)) return { error: "invalidForm" };
  const texts = readTexts(page, locale, Object.fromEntries(formData));
  if (!texts) return { error: "invalidForm" };
  const check = checkEmailPage(page, locale, texts);
  if (!check.ok) return { error: check.error, key: check.key, values: check.values };
  const changed = await saveEmailPage(page, locale, texts, user.name);
  if (changed.length > 0) {
    // Which keys, never their text.
    await logAudit(user, {
      action: "email.update",
      targetType: "site",
      details: { page, locale, keys: changed },
    });
  }
  refresh();
  return { saved: (prev.saved ?? 0) + 1 };
}

/** Sends the email as previewed (typed wording included) to the staff member's own address. */
export async function sendTestEmailAction(
  page: string,
  locale: string,
  texts: unknown,
  sample?: string,
): Promise<EmailEditorState> {
  const { user } = await requireAdmin("LEGAL");
  if (!isEmailPage(page) || !hasLocale(routing.locales, locale)) return { error: "invalidForm" };
  const draft = readTexts(page, locale, texts);
  if (!draft) return { error: "invalidForm" };
  const check = checkEmailPage(page, locale, draft);
  if (!check.ok) return { error: check.error, key: check.key, values: check.values };
  const email = await draftEmail(page, locale, draft, sample);
  try {
    // Logged as a test, not as the customer email it shows (D60).
    await sendEmail({ ...email, to: user.email, template: "test", userId: user.id });
  } catch (e) {
    console.error("[email-texts] test not sent:", e instanceof Error ? e.message : e);
    return { error: "sendFailed" };
  }
  return { sentTo: user.email };
}
