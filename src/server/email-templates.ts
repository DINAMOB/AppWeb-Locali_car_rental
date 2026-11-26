import "server-only";
import { createFormatter, createTranslator } from "next-intl";
import { routing, type Locale } from "@/i18n/routing";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { discountDaysText, durationKind } from "@/lib/discount";
import { env } from "@/lib/env";
import type { LegalInfo } from "@/lib/legal-info";
import { formatCents } from "@/lib/money";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { rentalDays, type VehicleCategory } from "@/lib/rental-search";
import type { Email } from "./email";
import { emailMessages } from "./email-texts";

// Emails are sent outside a page render (auth callbacks, actions, scripts), so they are
// translated with the recipient's locale (User.locale) instead of the request's, with the
// wording staff changed on /admin/emails (src/server/email-texts.ts).

/** User.locale is free text in the database: anything unknown falls back to French. */
export function emailLocale(value: unknown): Locale {
  return (routing.locales as readonly unknown[]).includes(value)
    ? (value as Locale)
    : routing.defaultLocale;
}

type Kind =
  | "test"
  | "accountDeletionScheduled"
  | "accountDeletedByAgency"
  | "verifyEmail"
  | "resetPassword"
  | "passwordChanged"
  | "changeEmailConfirm"
  | "verifyNewEmail"
  | "twoFactorCode"
  | "accountSetup"
  | "guestBookingConfirm"
  | "accountDeleted"
  | "bookingCancelled"
  | "problemReported"
  | "problemFixed"
  | "bookingConfirmed"
  | "bookingReceived"
  | "depositReminder"
  | "depositReminderLast"
  | "depositReminderCounter"
  | "discountRequestApproved"
  | "discountRequestRejected"
  | "discountOffer"
  | "extensionApproved"
  | "extensionRejected"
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
  values: {
    name?: string;
    url?: string;
    reference?: string;
    email?: string;
    code?: string;
    date?: string;
  } = {},
  extra: string[] = [],
): Email {
  const t = createTranslator({ locale, messages: emailMessages(locale), namespace: "Email" });
  const vars = {
    name: values.name ?? "",
    reference: values.reference ?? "",
    email: values.email ?? "",
    code: values.code ?? "",
    date: values.date ?? "",
  };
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

/**
 * Link of an account without a password: choose one. After a booking made without an account,
 * the same link confirms that booking (`reference`), which is released if nobody clicks.
 */
export const accountSetupEmail = (
  to: string,
  locale: Locale,
  name: string,
  url: string,
  reference?: string,
) =>
  build(reference ? "guestBookingConfirm" : "accountSetup", to, locale, { name, url, reference });

/** Sign-in code (second factor), and the code that turns this method on. */
export const twoFactorCodeEmail = (to: string, locale: Locale, name: string, code: string) =>
  build("twoFactorCode", to, locale, { name, code });

/** Last step of an email change, sent to the new address. */
export const verifyNewEmail = (to: string, locale: Locale, name: string, url: string) =>
  build("verifyNewEmail", to, locale, { name, url });

/** Sent to the current address: approve the move to `newEmail` (then the new one confirms). */
export const changeEmailConfirmationEmail = (
  to: string,
  locale: Locale,
  name: string,
  newEmail: string,
  url: string,
) => build("changeEmailConfirm", to, locale, { name, url, email: newEmail });

export const accountDeletedEmail = (to: string, locale: Locale, name: string) =>
  build("accountDeleted", to, locale, { name });

/** Deletion planned by the agency: `date` (already formatted) is when it happens. */
export const accountDeletionScheduledEmail = (
  to: string,
  locale: Locale,
  name: string,
  date: string,
) => build("accountDeletionScheduled", to, locale, { name, date });

/** Sent once the planned deletion is done: the last email to this address. */
export const accountDeletedByAgencyEmail = (to: string, locale: Locale, name: string) =>
  build("accountDeletedByAgency", to, locale, { name });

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
  const t = createTranslator({ locale, messages: emailMessages(locale) });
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

/**
 * To a developer account: a staff member reported a problem (developer space, /dev). Page and
 * words as typed, escaped in the HTML.
 */
export function problemReportedEmail(
  to: string,
  locale: Locale,
  report: { reporterName: string; page: string; description: string; context: string | null },
) {
  const t = createTranslator({
    locale,
    messages: emailMessages(locale),
    namespace: "Email.problemReported",
  });
  const site = env.BETTER_AUTH_URL.replace(/\/$/, "");
  return build(
    "problemReported",
    to,
    locale,
    { name: report.reporterName, url: `${site}/${locale}/developer` },
    [
      t("page", { page: `${site}${report.page}` }),
      report.description,
      ...(report.context ? [t("context", { context: report.context })] : []),
    ],
  );
}

/** To the staff member who reported it: the developer marked the problem fixed. */
export function problemFixedEmail(
  to: string,
  locale: Locale,
  name: string,
  report: { description: string; devNote: string | null },
) {
  const t = createTranslator({
    locale,
    messages: emailMessages(locale),
    namespace: "Email.problemFixed",
  });
  const site = env.BETTER_AUTH_URL.replace(/\/$/, "");
  return build("problemFixed", to, locale, { name, url: `${site}/${locale}/admin/support` }, [
    t("reported", { description: report.description.slice(0, 300) }),
    ...(report.devNote ? [t("note", { note: report.devNote })] : []),
  ]);
}

/** Staff confirmed the booking (paid at the counter): the invoice now exists. */
export const bookingConfirmedEmail = (
  to: string,
  locale: Locale,
  name: string,
  reference: string,
  bookingId: string,
) =>
  build("bookingConfirmed", to, locale, {
    name,
    reference,
    url: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}/account/bookings/${bookingId}`,
  });

/**
 * Newsletter: a new offer. Commercial email: the unsubscribe link is in the text and in the
 * List-Unsubscribe headers, which give mail clients their one-click button (RFC 8058).
 */
export function discountOfferEmail(
  to: string,
  locale: Locale,
  name: string,
  d: {
    percent: number;
    code: string | null;
    minDays: number;
    maxDays: number | null;
    userId: string | null;
    vehicleId: string | null;
    category: VehicleCategory | null;
    startsAt: Date | null;
    endsAt: Date | null;
    weekdays: number[];
    days: Date[];
    vehicle: { brand: string; model: string } | null;
  },
  userId: string,
  token: string,
): Email {
  const t = createTranslator({ locale, messages: emailMessages(locale) });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  const base = env.BETTER_AUTH_URL.replace(/\/$/, "");
  const site = `${base}/${locale}`;
  const signed = new URLSearchParams({ u: userId, t: token }).toString();

  const kind = durationKind(d.minDays, d.maxDays);
  const length =
    kind === "any" ? "" : t(`Quote.duration.${kind}`, { min: d.minDays, max: d.maxDays ?? 0 });
  const day = (date: Date) => format.dateTime(date, { dateStyle: "long" });
  // endsAt is exclusive: the last day is the one before that midnight.
  const until = d.endsAt && day(new Date(d.endsAt.getTime() - 1));
  const from = d.startsAt && day(d.startsAt);
  const when =
    from && until
      ? t("Quote.offerBetween", { from, until })
      : until
        ? t("Quote.offerUntil", { until })
        : from
          ? t("Quote.offerFrom", { from })
          : "";
  const on = discountDaysText(
    d,
    (dt, o) => format.dateTime(dt, o),
    (l, o) => format.list(l, o),
  )
    .map((days) => t("Quote.offerOn", { days }))
    .join("");
  const scope = d.vehicle
    ? t("Email.discountOffer.scopeVehicle", { vehicle: `${d.vehicle.brand} ${d.vehicle.model}` })
    : d.category
      ? t("Email.discountOffer.scopeCategory", { category: t(`Cars.category.${d.category}`) })
      : t("Email.discountOffer.scopeAll");

  const email = build(
    "discountOffer",
    to,
    locale,
    { name, url: d.vehicleId ? `${site}/cars/${d.vehicleId}` : `${site}/cars` },
    [
      `${t("Quote.offer", { percent: d.percent })}${length}${d.days.length > 0 ? "" : when}${on}.`,
      scope,
      ...(d.userId ? [t("Email.discountOffer.personal")] : []),
      ...(d.code ? [t("Email.discountOffer.code", { code: d.code })] : []),
      t("Email.discountOffer.alreadyBooked"),
      t("Email.discountOffer.unsubscribe", { url: `${site}/unsubscribe?${signed}` }),
    ],
  );
  return {
    ...email,
    headers: {
      "List-Unsubscribe": `<${base}/api/newsletter/unsubscribe?${signed}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

/** Staff answered a customer's request for an offer that came out after their order. */
export function discountRequestEmail(
  approved: boolean,
  to: string,
  locale: Locale,
  name: string,
  booking: { id: string; reference: string },
  percent: number,
  totalCents: number,
) {
  const t = createTranslator({ locale, messages: emailMessages(locale), namespace: "Email" });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  const values = { percent, total: formatCents(format, totalCents) };
  return build(
    approved ? "discountRequestApproved" : "discountRequestRejected",
    to,
    locale,
    {
      name,
      reference: booking.reference,
      url: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}/account/bookings/${booking.id}`,
    },
    [t(approved ? "discountRequestApproved.detail" : "discountRequestRejected.detail", values)],
  );
}

/** Same time zone as the site (src/i18n/request.ts): the agency's. */
const AGENCY_TIME_ZONE = "Indian/Reunion";

export type BookingReceivedDetails = {
  id: string;
  reference: string;
  startAt: Date;
  endAt: Date;
  totalCents: number;
  depositCents: number;
  discountCents: number;
  discountPercent: number | null;
  termsVersion: string | null;
  vehicle: { brand: string; model: string };
};

/**
 * Reminder to hold the deposit online (sendDepositReminders): the first when it opens, the last the
 * day before the pick-up, which says when the booking lapses without it (src/lib/booking-lapse.ts).
 */
export function depositReminderEmail(
  to: string,
  locale: Locale,
  name: string,
  /** 1, 2: online hold; "counter": no online payment, the deposit is taken at the agency. */
  stage: 1 | 2 | "counter",
  booking: { id: string; reference: string; startAt: Date; depositCents: number; lapsesAt: Date },
) {
  const t = createTranslator({ locale, messages: emailMessages(locale), namespace: "Email" });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  const date = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  return build(
    stage === 1
      ? "depositReminder"
      : stage === 2
        ? "depositReminderLast"
        : "depositReminderCounter",
    to,
    locale,
    { name, reference: booking.reference, url: `${site}/account/bookings/${booking.id}` },
    [
      t("depositReminderDetails", {
        deposit: formatCents(format, booking.depositCents),
        start: date(booking.startAt),
      }),
      t("depositReminderLapse", { lapse: date(booking.lapsesAt) }),
    ],
  );
}

/**
 * Confirmation of an order on a durable medium (code de la consommation, art. L221-13):
 * what was booked, the price, the payment and deposit terms, the pending status, the seller,
 * the cancellation rules, the mediator when known, and the version of the terms accepted with a
 * link to the customer's frozen contract (which holds their full text). `seller`: getLegalInfo(),
 * read by the caller so this stays pure. Never the driver's licence number, birth date or address
 * (docs/legal.md: no sensitive data in emails).
 */
export function bookingReceivedEmail(
  to: string,
  locale: Locale,
  name: string,
  booking: BookingReceivedDetails,
  seller: LegalInfo,
) {
  const t = createTranslator({
    locale,
    messages: emailMessages(locale),
    namespace: "Email.bookingReceived",
  });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  const date = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
  const join = (parts: (string | null)[], separator: string) =>
    parts.filter((p): p is string => !!p).join(separator);
  const sellerText = join([seller.companyName, seller.legalForm, seller.address], ", ");
  const contact = join([seller.phone, seller.email], " · ");
  const mediator = seller.mediatorName
    ? join([seller.mediatorName, seller.mediatorWebsite], " · ")
    : null;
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
      ...(booking.discountPercent === null
        ? []
        : [
            t("discount", {
              percent: booking.discountPercent,
              amount: formatCents(format, booking.discountCents),
            }),
          ]),
      t("deposit", { deposit: formatCents(format, booking.depositCents) }),
      t("status"),
      t("cancellation", {
        hours: RENTAL_POLICY.cancellationNoticeHours,
        percent: RENTAL_POLICY.cancellationFeePercent,
        grace: RENTAL_POLICY.noShowGraceHours,
      }),
      ...(booking.termsVersion
        ? [
            t("terms", {
              version: booking.termsVersion,
              url: `${site}/account/bookings/${booking.id}/contract`,
            }),
          ]
        : []),
      t("noWithdrawal"),
      ...(sellerText ? [t("seller", { seller: sellerText })] : []),
      ...(contact ? [t("contact", { contact })] : []),
      ...(mediator ? [t("mediator", { mediator })] : []),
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

/** Answer to an extension, or an extension decided by staff: the new return and the extra amount. */
export function extensionDecidedEmail(
  to: string,
  locale: Locale,
  name: string,
  approved: boolean,
  d: { reference: string; bookingId: string; newEndAt: Date; extraCents: number },
) {
  const kind = approved ? "extensionApproved" : "extensionRejected";
  const t = createTranslator({
    locale,
    messages: emailMessages(locale),
    namespace: "Email.extensionApproved",
  });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  return build(
    kind,
    to,
    locale,
    {
      name,
      reference: d.reference,
      url: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}/account/bookings/${d.bookingId}`,
    },
    approved
      ? [
          t("detail", {
            end: format.dateTime(d.newEndAt, DATE_TIME_FORMAT),
            extra: formatCents(format, d.extraCents),
          }),
        ]
      : [],
  );
}
