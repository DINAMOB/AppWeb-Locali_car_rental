import "server-only";
import { createFormatter, createTranslator } from "next-intl";
import { routing, type Locale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/date-format";
import { discountDaysText, durationKind } from "@/lib/discount";
import { documentToken } from "@/lib/document-token";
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
  | "bookingLinkConfirm"
  | "staffNewBooking"
  | "staffNightBooking"
  | "staffSignReminder"
  | "accountDeleted"
  | "problemReported"
  | "problemFixed"
  | "bookingConfirmed"
  | "bookingReceived"
  | "nightBookingApproved"
  | "nightBookingDeclined"
  | "depositReminder"
  | "depositReminderLast"
  | "depositReminderCounter"
  | "discountOffer"
  | "extensionApproved"
  | "extensionRejected"
  | "contractToSign"
  | "contractSigned"
  | "partnerInvoice"
  | "customerInvoice";

/**
 * Builds one email from messages/<locale>.json (Email.<kind>): subject, title, body
 * paragraphs and, for emails with a link, a button plus the raw link for clients
 * that block buttons. `extra` paragraphs (already translated) go between body and note.
 * `buttonFirst`: the button right under the first paragraph, when the email exists for it
 * (a contract to sign, an invoice to open): nobody should scroll to find it.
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
  buttonFirst = false,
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
  // A reply address configured (MAIL_REPLY_TO): replies are read, the footer invites them.
  const footer = t(env.MAIL_REPLY_TO ? "footerReply" : "footer");

  const buttonLine = button ? [`${button.label} : ${button.url}`] : [];
  const text = [
    tr("title"),
    ...(buttonFirst
      ? [paragraphs[0], ...buttonLine, ...paragraphs.slice(1)]
      : [...paragraphs, ...buttonLine]),
    footer,
  ].join("\n\n");

  return {
    to,
    template: kind,
    subject: tr("subject"),
    text,
    html: layout(locale, tr("title"), paragraphs, footer, button, buttonFirst ? 1 : undefined),
  };
}

export const testEmail = (to: string, locale: Locale) => build("test", to, locale);

/**
 * Internal alert to a staff member (D39, src/server/staff-alerts.ts): a new booking whose contract
 * waits for signatures, one for the night to accept (D62), or the reminder. Reference, dates and car only, never the customer.
 */
export function staffAlertEmail(
  to: string,
  locale: Locale,
  kind: "staffNewBooking" | "staffNightBooking" | "staffSignReminder",
  booking: { reference: string; dates: string; car: string; url: string },
) {
  return build(
    kind,
    to,
    locale,
    { reference: booking.reference, date: booking.dates, url: booking.url },
    [booking.car],
    true,
  );
}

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

/**
 * A booking made without signing in, no password wanted or an account already there (D37): one
 * click confirms it. The link only works for this booking (documentToken), and the page asks for
 * a click on a button (a mail scanner opening links confirms nothing).
 */
export function bookingLinkConfirmEmail(
  to: string,
  locale: Locale,
  name: string,
  booking: { id: string; reference: string },
) {
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  const token = documentToken("booking-confirm", booking.id, env.BETTER_AUTH_SECRET);
  return build(
    "bookingLinkConfirm",
    to,
    locale,
    { name, reference: booking.reference, url: `${site}/book/confirm/${booking.id}?t=${token}` },
    [],
    true,
  );
}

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
    // Not "note": build() adds a key of that name to every email, without its {note} value.
    ...(report.devNote ? [t("devNote", { note: report.devNote })] : []),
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

/** Same time zone as the site (src/i18n/request.ts): the agency's. */
const AGENCY_TIME_ZONE = "Indian/Reunion";

/** Figures of the night rule quoted by "statusToApprove" (D62). */
const NIGHT_HOURS = { from: RENTAL_POLICY.nightStartHour, to: RENTAL_POLICY.nightEndHour };

export type BookingReceivedDetails = {
  id: string;
  reference: string;
  startAt: Date;
  /** Null: courtesy car lent without an end (SAV). */
  endAt: Date | null;
  totalCents: number;
  depositCents: number;
  discountCents: number;
  discountPercent: number | null;
  termsVersion: string | null;
  /** Null: booking taken by the agency, accepted by signing the contract (D85). */
  termsAcceptedAt: Date | null;
  /** CONFIRMED at once (D32); PENDING: waits for its link (guest), for staff (night, D62) or both. */
  status: string;
  expiresAt: Date | null;
  needsApproval: boolean;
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
  const date = (d: Date) => formatDateTime(format, d);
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
      // At the counter (D32) the booking is confirmed: nothing lapses, staff cancels a no-show.
      ...(stage === "counter"
        ? []
        : [t("depositReminderLapse", { lapse: date(booking.lapsesAt) })]),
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
  const date = (d: Date) => formatDateTime(format, d);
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
      booking.endAt
        ? t("dates", {
            start: date(booking.startAt),
            end: date(booking.endAt),
            days: rentalDays(booking.startAt, booking.endAt),
          })
        : t("datesOpen", { start: date(booking.startAt) }),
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
      ...(booking.status !== "PENDING"
        ? [t("status")]
        : [
            // Agency bookings PENDING (courtesy car) keep the same sentence as before D62.
            ...(booking.expiresAt || !booking.needsApproval ? [t("statusToConfirm")] : []),
            ...(booking.needsApproval ? [t("statusToApprove", NIGHT_HOURS)] : []),
          ]),
      t("cancellation", {
        hours: RENTAL_POLICY.cancellationNoticeHours,
        percent: RENTAL_POLICY.cancellationFeePercent,
        grace: RENTAL_POLICY.noShowGraceHours,
      }),
      ...(booking.termsVersion
        ? [
            t(booking.termsAcceptedAt ? "terms" : "termsToSign", {
              version: booking.termsVersion,
              // The terms on the site, not as a PDF (owner request 2026-12-24): the contract
              // sent to be signed carries their full frozen text (durable medium, L221-13).
              url: `${site}/terms`,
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

/** Staff accepted a booking for the night (D62): it is confirmed, with the hours agreed. */
export function nightBookingApprovedEmail(
  to: string,
  locale: Locale,
  name: string,
  booking: { id: string; reference: string; startAt: Date; endAt: Date | null },
) {
  const t = createTranslator({
    locale,
    messages: emailMessages(locale),
    namespace: "Email.nightBookingApproved",
  });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  return build(
    "nightBookingApproved",
    to,
    locale,
    {
      name,
      reference: booking.reference,
      url: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}/account/bookings/${booking.id}`,
    },
    booking.endAt
      ? [
          t("dates", {
            start: formatDateTime(format, booking.startAt),
            end: formatDateTime(format, booking.endAt),
          }),
        ]
      : [],
  );
}

/** A night booking the agency refused, or did not accept in time (D62): cancelled, nothing due. */
export function nightBookingDeclinedEmail(
  to: string,
  locale: Locale,
  name: string,
  booking: { reference: string; startAt: Date; endAt: Date | null },
) {
  const t = createTranslator({
    locale,
    messages: emailMessages(locale),
    namespace: "Email.nightBookingDeclined",
  });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  return build(
    "nightBookingDeclined",
    to,
    locale,
    {
      name,
      reference: booking.reference,
      url: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}/cars`,
    },
    booking.endAt
      ? [
          t("dates", {
            start: formatDateTime(format, booking.startAt),
            end: formatDateTime(format, booking.endAt),
          }),
        ]
      : [],
  );
}

/** Minimal inline-styled layout: email clients ignore stylesheets and most modern CSS. */
function layout(
  locale: Locale,
  title: string,
  paragraphs: string[],
  footer: string,
  button?: { label: string; url: string },
  /** Paragraphs before the button; all of them by default. */
  buttonAfter = paragraphs.length,
) {
  const html = (list: string[]) =>
    list.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`).join("");
  // Dark text on the brand orange: white on orange is unreadable (docs/charte-graphique.md).
  const cta = button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 20px;background:#f4a75d;color:#232b31;font-weight:bold;text-decoration:none;border-radius:4px">${escapeHtml(button.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#5b6670;word-break:break-all">${escapeHtml(button.url)}</p>`
    : "";
  return `<!doctype html><html lang="${locale}"><body style="margin:0;padding:24px;background:#ffffff;color:#404d56;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;border-top:4px solid #f4a75d;padding-top:16px">
<p style="margin:0 0 24px;font-size:20px;font-weight:bold">Locali</p>
<h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(title)}</h1>
${html(paragraphs.slice(0, buttonAfter))}${cta}${html(paragraphs.slice(buttonAfter))}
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

/**
 * Answer to an extension, or an extension decided by staff: the new return and the extra amount.
 * Accepted: the contract by its personal link (D78), which shows the extension and takes the new
 * signature; a customer added by the agency has no password, and the account page is a 404 for
 * anyone else signed in. Refused: only ever answers a request made from the account.
 */
export function extensionDecidedEmail(
  to: string,
  locale: Locale,
  name: string,
  approved: boolean,
  /** `extraCents` null: courtesy car (SAV, D76), the partner pays and the price is not shown. */
  d: { reference: string; bookingId: string; newEndAt: Date; extraCents: number | null },
) {
  const kind = approved ? "extensionApproved" : "extensionRejected";
  const t = createTranslator({
    locale,
    messages: emailMessages(locale),
    namespace: "Email.extensionApproved",
  });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  const token = documentToken("contract-sign", d.bookingId, env.BETTER_AUTH_SECRET);
  return build(
    kind,
    to,
    locale,
    {
      name,
      reference: d.reference,
      url: approved
        ? `${site}/sign/${d.bookingId}?t=${token}`
        : `${site}/account/bookings/${d.bookingId}`,
    },
    approved
      ? [
          d.extraCents === null
            ? t("detailCourtesy", { end: formatDateTime(format, d.newEndAt) })
            : t("detail", {
                end: formatDateTime(format, d.newEndAt),
                extra: formatCents(format, d.extraCents),
              }),
        ]
      : [],
  );
}

/**
 * Email n°1 (D34, and any booking the agency signed first): the contract is ready, one click opens
 * it and signs, no account needed. The link only works for this booking (documentToken).
 */
export function contractToSignEmail(
  to: string,
  locale: Locale,
  name: string,
  booking: { id: string; reference: string },
) {
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  const token = documentToken("contract-sign", booking.id, env.BETTER_AUTH_SECRET);
  return build(
    "contractToSign",
    to,
    locale,
    { name, reference: booking.reference, url: `${site}/sign/${booking.id}?t=${token}` },
    [],
    true,
  );
}

/**
 * Both sides have signed (D61): the signed contract goes with this email as a PDF (attached by
 * the caller), and the same personal link opens it at any time.
 */
export function contractSignedEmail(
  to: string,
  locale: Locale,
  name: string,
  booking: { id: string; reference: string },
) {
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  const token = documentToken("contract-sign", booking.id, env.BETTER_AUTH_SECRET);
  return build(
    "contractSigned",
    to,
    locale,
    { name, reference: booking.reference, url: `${site}/sign/${booking.id}?t=${token}` },
    [],
    true,
  );
}

/**
 * Email n°2 (D34): the after-sales partner's invoice for a courtesy car, with its order number.
 * The link opens the invoice to print or save as PDF, without an account (documentToken).
 */
export function partnerInvoiceEmail(
  to: string,
  locale: Locale,
  d: {
    partner: string;
    invoice: { id: string; number: string; totalCents: number };
    orderNumber: string;
    /** Plate of the customer car in repair, from the order form (D40). */
    plate: string;
    /** The partner's repair-order number, when staff typed one. */
    repairOrder?: string | null;
    reference: string;
    driver: string;
  },
) {
  const t = createTranslator({ locale, messages: emailMessages(locale), namespace: "Email" });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  const token = documentToken("partner-invoice", d.invoice.id, env.BETTER_AUTH_SECRET);
  return build(
    "partnerInvoice",
    to,
    locale,
    {
      name: d.partner,
      reference: d.reference,
      url: `${site}/documents/invoice/${d.invoice.id}?t=${token}`,
    },
    [
      t("partnerInvoice.details", {
        number: d.invoice.number,
        order: d.orderNumber,
        plate: d.plate,
        driver: d.driver,
        total: formatCents(format, d.invoice.totalCents),
      }),
      ...(d.repairOrder ? [t("partnerInvoice.repairOrder", { number: d.repairOrder })] : []),
    ],
    true,
  );
}

/**
 * The customer's invoice once paid at the counter (owner request: "send the invoice, with the
 * contract"): one link opens the invoice, another the contract, both without an account.
 * `copy`: to someone else than the customer, never the contract's link (it signs in their name).
 */
export function customerInvoiceEmail(
  to: string,
  locale: Locale,
  name: string,
  d: {
    invoice: { id: string; number: string; totalCents: number };
    bookingId: string;
    reference: string;
    copy?: boolean;
  },
) {
  const t = createTranslator({ locale, messages: emailMessages(locale), namespace: "Email" });
  const format = createFormatter({ locale, timeZone: AGENCY_TIME_ZONE });
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  const invoiceToken = documentToken("customer-invoice", d.invoice.id, env.BETTER_AUTH_SECRET);
  const contractToken = documentToken("contract-sign", d.bookingId, env.BETTER_AUTH_SECRET);
  return build(
    "customerInvoice",
    to,
    locale,
    {
      name,
      reference: d.reference,
      url: `${site}/documents/invoice/${d.invoice.id}?t=${invoiceToken}`,
    },
    [
      t("customerInvoice.details", {
        number: d.invoice.number,
        total: formatCents(format, d.invoice.totalCents),
      }),
      ...(d.copy
        ? []
        : [
            t("customerInvoice.contract", {
              url: `${site}/sign/${d.bookingId}?t=${contractToken}`,
            }),
          ]),
    ],
    true,
  );
}
