import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createTranslator } from "next-intl";
import { routing, type Locale } from "@/i18n/routing";
import {
  allowedEmailValues,
  checkEmailText,
  requiredEmailValues,
  emailPageKeys,
  mergeEmailTexts,
  type EmailPage,
  type EmailTextError,
} from "@/lib/email-texts";
import { prisma } from "@/lib/prisma";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

// Email wording changed by staff (/admin/emails): EmailText rows replace keys of the "Email"
// messages. Emails are built synchronously (src/server/email-templates.ts), so the rows are kept
// in memory: loaded when the server starts (src/instrumentation.ts), reloaded after each change
// here and at most a minute after a change made by another server instance.

export const EMAIL_MESSAGES = { fr, en } satisfies Record<Locale, unknown>;
type Messages = (typeof EMAIL_MESSAGES)[Locale];
type Changes = Record<Locale, Record<string, string>>;

/** On globalThis: instrumentation and the routes are separate bundles sharing one process. */
const store = globalThis as unknown as {
  emailTexts?: { changes: Changes; loadedAt: number; loading: Promise<void> | null };
};
const state = (store.emailTexts ??= { changes: { fr: {}, en: {} }, loadedAt: 0, loading: null });
const RELOAD_AFTER_MS = 60_000;

/** Wording typed on the admin page and not saved yet: used by the preview only. */
const draft = new AsyncLocalStorage<{ locale: Locale; texts: Record<string, string> }>();

export async function loadEmailTexts(): Promise<void> {
  const rows = await prisma.emailText.findMany({
    select: { locale: true, key: true, value: true },
  });
  const changes: Changes = { fr: {}, en: {} };
  for (const r of rows) {
    if ((routing.locales as readonly string[]).includes(r.locale)) {
      changes[r.locale as Locale][r.key] = r.value;
    }
  }
  state.changes = changes;
  state.loadedAt = Date.now();
}

function reloadSoon() {
  if (state.loading || Date.now() - state.loadedAt < RELOAD_AFTER_MS) return;
  state.loading = loadEmailTexts()
    .catch((e) => console.error("[email-texts] not reloaded:", e instanceof Error ? e.message : e))
    .finally(() => {
      state.loading = null;
    });
}

/** Messages to build an email with: the defaults, the saved changes, then the preview's draft. */
export function emailMessages(locale: Locale): Messages {
  reloadSoon();
  const preview = draft.getStore();
  const changes = {
    ...state.changes[locale],
    ...(preview?.locale === locale ? preview.texts : {}),
  };
  const base = EMAIL_MESSAGES[locale];
  if (Object.keys(changes).length === 0) return base;
  return { ...base, Email: mergeEmailTexts(base.Email, changes) } as Messages;
}

/** Runs `build` as if `texts` were saved for `locale` (the preview), without saving anything. */
export function withDraftEmailTexts<T>(
  locale: Locale,
  texts: Record<string, string>,
  build: () => T,
) {
  return draft.run({ locale, texts }, build);
}

/** The keys of one admin page with their default and current text. */
export function emailPageTexts(page: EmailPage, locale: Locale) {
  const keys = emailPageKeys(EMAIL_MESSAGES[locale].Email, page);
  const defaults = new Map(keys.map((k) => [k.key, k.text]));
  return keys.map(({ key, text }) => ({
    key,
    defaultText: text,
    text: state.changes[locale][key] ?? text,
    changed: key in state.changes[locale],
    values: allowedEmailValues(page, key, defaults),
  }));
}

export type EmailTextCheck =
  | { ok: true }
  | { ok: false; key: string; error: EmailTextError | "invalidSyntax"; values?: string[] };

/**
 * Every typed text against its default: only values the email provides, and a message the translator can
 * read (a stray brace would otherwise fail when the email is sent).
 */
export function checkEmailPage(
  page: EmailPage,
  locale: Locale,
  texts: Record<string, string>,
): EmailTextCheck {
  const defaults = new Map(
    emailPageKeys(EMAIL_MESSAGES[locale].Email, page).map((k) => [k.key, k.text]),
  );
  for (const [key, text] of Object.entries(texts)) {
    const defaultText = defaults.get(key);
    if (defaultText === undefined) return { ok: false, key, error: "invalidSyntax" };
    const allowed = allowedEmailValues(page, key, defaults);
    const check = checkEmailText(text, allowed, requiredEmailValues(key));
    if (!check.ok) return { ok: false, key, error: check.error, values: check.values };
    let failed = false;
    const t = createTranslator({
      locale,
      messages: { x: text.trim() },
      onError: () => {
        failed = true;
      },
    });
    const sample = Object.fromEntries(allowed.map((v) => [v, 2]));
    t("x" as never, sample as never);
    if (failed) return { ok: false, key, error: "invalidSyntax" };
  }
  return { ok: true };
}

/**
 * Saves one page for one language: a text equal to its default removes the change, any other
 * is stored. Caller has run requireAdmin and checkEmailPage. Returns the keys that changed.
 */
export async function saveEmailPage(
  page: EmailPage,
  locale: Locale,
  texts: Record<string, string>,
  staffName: string,
): Promise<string[]> {
  const defaults = new Map(
    emailPageKeys(EMAIL_MESSAGES[locale].Email, page).map((k) => [k.key, k.text]),
  );
  const changed: string[] = [];
  await prisma.$transaction(async (tx) => {
    for (const [key, raw] of Object.entries(texts)) {
      const value = raw.trim();
      const before = state.changes[locale][key] ?? defaults.get(key);
      if (value === before) continue;
      changed.push(key);
      if (value === defaults.get(key)) {
        await tx.emailText.deleteMany({ where: { locale, key } });
      } else {
        await tx.emailText.upsert({
          where: { locale_key: { locale, key } },
          create: { locale, key, value, updatedByName: staffName },
          update: { value, updatedByName: staffName },
        });
      }
    }
  });
  await loadEmailTexts();
  return changed;
}

/** Pages with a changed text, per language, read from the database (the list page). */
export async function listChangedEmailPages(): Promise<Record<Locale, Set<string>>> {
  const rows = await prisma.emailText.findMany({ select: { locale: true, key: true } });
  const out: Record<Locale, Set<string>> = { fr: new Set(), en: new Set() };
  for (const r of rows) {
    if (!(routing.locales as readonly string[]).includes(r.locale)) continue;
    const [first, second] = r.key.split(".");
    out[r.locale as Locale].add(second === undefined ? "common" : first);
  }
  return out;
}
