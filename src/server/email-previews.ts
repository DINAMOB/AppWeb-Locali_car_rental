import "server-only";
import type { Locale } from "@/i18n/routing";
import { env } from "@/lib/env";
import type { EmailKind } from "@/lib/email-texts";
import type { LegalInfo } from "@/lib/legal-info";
import type { Email } from "./email";
import {
  contractToSignEmail,
  contractSignedEmail,
  customerInvoiceEmail,
  partnerInvoiceEmail,
  accountDeletedByAgencyEmail,
  accountDeletedEmail,
  accountDeletionScheduledEmail,
  accountSetupEmail,
  bookingLinkConfirmEmail,
  bookingConfirmedEmail,
  bookingReceivedEmail,
  nightBookingApprovedEmail,
  nightBookingDeclinedEmail,
  changeEmailConfirmationEmail,
  depositReminderEmail,
  discountOfferEmail,
  extensionDecidedEmail,
  passwordChangedEmail,
  resetPasswordEmail,
  twoFactorCodeEmail,
  verifyEmail,
  verifyNewEmail,
} from "./email-templates";

// The email a customer would receive, built with made-up data, for the wording page
// (/admin/emails). Same builders as the real sends: what staff see is what customers get.

const TO = "camille.exemple@example.com";
const NAME = "Camille Exemple";
const REFERENCE = "LOC-EXEMPL";
const BOOKING_ID = "00000000-0000-4000-8000-000000000000";

/** Dates a week ahead, at the agency's usual hours: the preview never shows a past booking. */
function sampleDates(now: Date) {
  const day = (n: number, hourUtc: number) => {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() + n);
    d.setUTCHours(hourUtc, 0, 0, 0);
    return d;
  };
  // 05:00 and 06:00 UTC = 09:00 and 10:00 at La Réunion (UTC+4).
  return { start: day(7, 5), end: day(10, 5), lapse: day(7, 6), newEnd: day(12, 5) };
}

export function buildEmailPreview(
  kind: EmailKind,
  locale: Locale,
  seller: LegalInfo,
  now: Date,
): Email {
  const site = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/${locale}`;
  const link = `${site}/exemple`;
  const d = sampleDates(now);
  const booking = { id: BOOKING_ID, reference: REFERENCE };
  switch (kind) {
    case "verifyEmail":
      return verifyEmail(TO, locale, NAME, link);
    case "accountSetup":
      return accountSetupEmail(TO, locale, NAME, link);
    case "guestBookingConfirm":
      return accountSetupEmail(TO, locale, NAME, link, REFERENCE);
    case "bookingLinkConfirm":
      return bookingLinkConfirmEmail(TO, locale, NAME, booking);
    case "resetPassword":
      return resetPasswordEmail(TO, locale, NAME, link);
    case "passwordChanged":
      return passwordChangedEmail(TO, locale, NAME);
    case "changeEmailConfirm":
      return changeEmailConfirmationEmail(TO, locale, NAME, "nouvelle.adresse@example.com", link);
    case "verifyNewEmail":
      return verifyNewEmail(TO, locale, NAME, link);
    case "twoFactorCode":
      return twoFactorCodeEmail(TO, locale, NAME, "482913");
    case "accountDeletionScheduled":
      return accountDeletionScheduledEmail(TO, locale, NAME, "28/11/2026 15:00");
    case "accountDeletedByAgency":
      return accountDeletedByAgencyEmail(TO, locale, NAME);
    case "accountDeleted":
      return accountDeletedEmail(TO, locale, NAME);
    case "bookingReceived":
      return bookingReceivedEmail(
        TO,
        locale,
        NAME,
        {
          ...booking,
          startAt: d.start,
          endAt: d.end,
          totalCents: 13_500,
          depositCents: 80_000,
          discountCents: 1_500,
          discountPercent: 10,
          termsVersion: "2026-11",
          termsAcceptedAt: new Date(),
          status: "CONFIRMED",
          expiresAt: null,
          needsApproval: false,
          vehicle: { brand: "Renault", model: "Clio" },
        },
        seller,
      );
    case "contractToSign":
      return contractToSignEmail(TO, locale, NAME, { id: BOOKING_ID, reference: REFERENCE });
    case "contractSigned":
      return contractSignedEmail(TO, locale, NAME, { id: BOOKING_ID, reference: REFERENCE });
    case "customerInvoice":
      return customerInvoiceEmail(TO, locale, NAME, {
        invoice: { id: BOOKING_ID, number: "F-2026-000042", totalCents: 12_000 },
        bookingId: BOOKING_ID,
        reference: REFERENCE,
      });
    case "partnerInvoice":
      return partnerInvoiceEmail(TO, locale, {
        partner: "Citroën Exemple",
        invoice: { id: BOOKING_ID, number: "F-2026-000042", totalCents: 12_000 },
        orderNumber: "BC-12345",
        plate: "AB-123-CD",
        repairOrder: "OR-67890",
        reference: REFERENCE,
        driver: NAME,
      });
    case "nightBookingDeclined":
      return nightBookingDeclinedEmail(TO, locale, NAME, {
        reference: REFERENCE,
        startAt: new Date(d.start.getTime() + 10 * 3_600_000),
        endAt: d.end,
      });
    case "nightBookingApproved":
      // 19:00 at La Réunion (15:00 UTC): a night pick-up, as this email is for.
      return nightBookingApprovedEmail(TO, locale, NAME, {
        ...booking,
        startAt: new Date(d.start.getTime() + 10 * 3_600_000),
        endAt: d.end,
      });
    case "bookingConfirmed":
      return bookingConfirmedEmail(TO, locale, NAME, REFERENCE, BOOKING_ID);
    case "depositReminder":
    case "depositReminderLast":
    case "depositReminderCounter":
      return depositReminderEmail(
        TO,
        locale,
        NAME,
        kind === "depositReminder" ? 1 : kind === "depositReminderLast" ? 2 : "counter",
        { ...booking, startAt: d.start, depositCents: 80_000, lapsesAt: d.lapse },
      );
    case "extensionApproved":
    case "extensionRejected":
      return extensionDecidedEmail(TO, locale, NAME, kind === "extensionApproved", {
        reference: REFERENCE,
        bookingId: BOOKING_ID,
        newEndAt: d.newEnd,
        extraCents: 9_000,
      });
    case "discountOffer":
      return discountOfferEmail(
        TO,
        locale,
        NAME,
        {
          percent: 15,
          code: "ETE2027",
          minDays: 3,
          maxDays: null,
          userId: null,
          vehicleId: null,
          category: null,
          startsAt: d.start,
          endsAt: d.newEnd,
          weekdays: [],
          days: [],
          vehicle: null,
        },
        BOOKING_ID,
        "exemple",
      );
  }
}
