import "server-only";
import { createFormatter, createTranslator } from "next-intl";
import { routing, type Locale } from "@/i18n/routing";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { env } from "@/lib/env";
import { formatCents } from "@/lib/money";
import { rentalDays } from "@/lib/rental-search";
import type { Email } from "./email";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

// Emails are sent outside a page render (auth callbacks, actions, scripts), so they are
// translated with the recipient's locale (User.locale) instead of the request's.
const MESSAGES = { fr, en } satisfies Record<Locale, unknown>;

/** User.locale is free text in the database: anything unknown falls back to French. */
export function emailLocale(value: unknown): Locale {
  return (routing.locales as readonly unknown[]).includes(value)
    ? (value as Locale)
    : routing.defaultLocale;
}

type Kind =
  | "test"
  | "verifyEmail"
  | "resetPassword"
  | "passwordChanged"
  | "accountDeleted"
  | "bookingCancelled"
  | "bookingReceived"
  | "licenseRejected";

/**
 * Builds one email from messages/<locale>.json (Email.<kind>): subject, title, body
 * paragraphs and, for emails with a link, a button plus the raw link for clients
 * that block buttons. `extra` paragraphs (already translated) go between body and note.
 */
function build(
  kind: Kind,
  to: string,
  locale: Locale,
  values: { name?: string; url?: string; reference?: string } = {},
  extra: string[] = [],
): Email {
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: "Email" });
  const vars = { name: values.name ?? "", reference: values.reference ?? "" };
  const tr = (key: string) => t(`${kind}.${key}` as Parameters<typeof t>[0], vars);
  const has = (key: string) => t.has(`${kind}.${key}` as Parameters<typeof t>[0]);

  const paragraphs = [tr("body"), ...extra, ...(has("note") ? [tr("note")] : [])];
  const button = values.url ? { label: tr("button"), url: values.url } : undefined;
  const footer = t("footer");

  const text = [
    tr("title"),
    ...paragraphs,
    ...(button ? [`${button.label} : ${button.url}`] : []),
    footer,
  ].join("\n\n");

  return {
    to,
    subject: tr("subject"),
    text,
    html: layout(locale, tr("title"), paragraphs, footer, button),
  };
}

export const testEmail = (to: string, locale: Locale) => build("test", to, locale);

export const verifyEmail = (to: string, locale: Locale, name: string, url: string) =>
  build("verifyEmail", to, locale, { name, url });

export const resetPasswordEmail = (to: string, locale: Locale, name: string, url: string) =>
  build("resetPassword", to, locale, { name, url });

export const passwordChangedEmail = (to: string, locale: Locale, name: string) =>
  build("passwordChanged", to, locale, { name });

export const accountDeletedEmail = (to: string, locale: Locale, name: string) =>
  build("accountDeleted", to, locale, { name });

/**
 * "Reason: …" and the staff note, in the customer's language. Reason keys come from
 * src/lib/admin-action.ts; the note is staff wording, sent as typed (escaped in the HTML).
 */
function reasonParagraphs(
  locale: Locale,
  list: "cancel" | "license",
  reason: string,
  note: string | null,
) {
  const t = createTranslator({ locale, messages: MESSAGES[locale] });
  const label = t(`Reasons.${list}.${reason}` as Parameters<typeof t>[0]);
  return [
    t("Email.reasonLine", { reason: label }),
    ...(note ? [t("Email.noteLine", { note })] : []),
  ];
}

export const bookingCancelledEmail = (
  to: string,
  locale: Locale,
  name: string,
  reference: string,
  reason: string,
  note: string | null,
) =>
  build(
    "bookingCancelled",
    to,
    locale,
    { name, reference },
    reasonParagraphs(locale, "cancel", reason, note),
  );

/** Same time zone as the site (src/i18n/request.ts): the agency's. */
const AGENCY_TIME_ZONE = "Indian/Reunion";

export type BookingReceivedDetails = {
  id: string;
  reference: string;
  startAt: Date;
  endAt: Date;
  totalCents: number;
  depositCents: number;
  termsVersion: string | null;
  vehicle: { brand: string; model: string };
};

/**
 * Confirmation of an order on a durable medium (code de la consommation, art. L221-13):
 * what was booked, the price, the payment and deposit terms, the pending status and the
 * version of the terms accepted with a link to them. Never the driver's licence number,
 * birth date or address (docs/legal.md: no sensitive data in emails).
 */
export function bookingReceivedEmail(
  to: string,
  locale: Locale,
  name: string,
  booking: BookingReceivedDetails,
) {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "Email.bookingReceived",
  });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  const date = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
  return build(
    "bookingReceived",
    to,
    locale,
    { name, reference: booking.reference, url: `${site}/account/bookings/${booking.id}` },
    [
      t("vehicle", { vehicle: `${booking.vehicle.brand} ${booking.vehicle.model}` }),
      t("dates", {
        start: date(booking.startAt),
        end: date(booking.endAt),
        days: rentalDays(booking.startAt, booking.endAt),
      }),
      t("total", { total: formatCents(format, booking.totalCents) }),
      t("deposit", { deposit: formatCents(format, booking.depositCents) }),
      t("status"),
      ...(booking.termsVersion
        ? [t("terms", { version: booking.termsVersion, url: `${site}/terms` })]
        : []),
      t("noWithdrawal"),
    ],
  );
}

/** Never includes the licence number itself (docs/legal.md: no licence data in emails). */
export const licenseRejectedEmail = (
  to: string,
  locale: Locale,
  name: string,
  reason: string,
  note: string | null,
) =>
  build("licenseRejected", to, locale, { name }, reasonParagraphs(locale, "license", reason, note));

/** Minimal inline-styled layout: email clients ignore stylesheets and most modern CSS. */
function layout(
  locale: Locale,
  title: string,
  paragraphs: string[],
  footer: string,
  button?: { label: string; url: string },
) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`).join("");
  // Dark text on the brand orange: white on orange is unreadable (docs/charte-graphique.md).
  const cta = button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 20px;background:#f4a75d;color:#232b31;font-weight:bold;text-decoration:none;border-radius:4px">${escapeHtml(button.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#5b6670;word-break:break-all">${escapeHtml(button.url)}</p>`
    : "";
  return `<!doctype html><html lang="${locale}"><body style="margin:0;padding:24px;background:#ffffff;color:#404d56;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;border-top:4px solid #f4a75d;padding-top:16px">
<p style="margin:0 0 24px;font-size:20px;font-weight:bold">Locali</p>
<h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(title)}</h1>
${body}${cta}
<p style="margin:32px 0 0;font-size:13px;color:#5b6670">${escapeHtml(footer)}</p>
</div></body></html>`;
}

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
