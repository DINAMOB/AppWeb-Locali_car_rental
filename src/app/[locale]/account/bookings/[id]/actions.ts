"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { redirect as redirectExternal } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import type { ExtensionFormState } from "@/components/extension-form";
import type { ReportSignState } from "@/components/fleet-care/report-sign-form";
import { parseNewEnd } from "@/lib/extension";
import { parseDrawing } from "@/lib/signature-drawing";
import { requireUser } from "@/server/auth";
import { signatureContext } from "@/server/contracts";
import { signInspection } from "@/server/inspection-signatures";
import { sendEmailAfterResponse } from "@/server/email";
import { emailLocale, extensionDecidedEmail } from "@/server/email-templates";
import { extensionCustomer, requestExtension, startExtensionPayment } from "@/server/extensions";
import { startDepositHold } from "@/server/deposits";
import { requestDiscount } from "@/server/discount-requests";
import { parseCancellationMessage } from "@/lib/cancellation-request";
import { requestCancellation } from "@/server/cancellation-requests";
import { allowAttempt } from "@/server/rate-limit";

/** Extension requests per account and hour: each one locks the vehicle row (securite-2). */
const EXTENSIONS_PER_USER = 10;
const HOUR_MS = 60 * 60_000;

/**
 * Bound to a booking in the page. The user comes from the session, the price is recomputed: the
 * page shows the outcome after the refresh, including when the offer has gone in the meantime.
 */
export async function requestDiscountAction(bookingId: string) {
  const { user } = await requireUser();
  if (!z.uuid().safeParse(bookingId).success) return;
  await requestDiscount(user.id, bookingId, new Date());
  refresh();
}

/**
 * Bound in the page: the customer asks the agency to cancel, with an optional message. Staff
 * decides on the booking page (and the dashboard); any refund is handled by the agency.
 */
export async function requestCancellationAction(bookingId: string, formData: FormData) {
  const { user } = await requireUser();
  if (!z.uuid().safeParse(bookingId).success) return;
  await requestCancellation(
    user.id,
    bookingId,
    parseCancellationMessage(formData.get("message")),
    new Date(),
  );
  refresh();
}

/** Bound in the page. Sends the customer to the Stripe page that holds the deposit on their card. */
export async function holdDepositAction(bookingId: string, pageLocale: string) {
  const { user } = await requireUser();
  if (!z.uuid().safeParse(bookingId).success) return;
  const locale = toLocale(pageLocale);
  let url: string | null = null;
  try {
    url = await startDepositHold(user.id, bookingId, locale, new Date());
  } catch (e) {
    console.error("[deposit] checkout failed:", e instanceof Error ? e.message : e);
  }
  // External address: next/navigation, the localised redirect only knows the site's own pages.
  if (url) redirectExternal(url);
  redirect({
    href: { pathname: `/account/bookings/${bookingId}`, query: { deposit: "error" } },
    locale,
  });
}

/**
 * Bound in the page. Accepted at once within the online limits (src/lib/extension.ts), otherwise
 * staff decides and the customer is told by email.
 */
export async function requestExtensionAction(
  bookingId: string,
  _prev: ExtensionFormState,
  formData: FormData,
): Promise<ExtensionFormState> {
  const { user } = await requireUser();
  const newEnd = parseNewEnd(formData);
  if (!z.uuid().safeParse(bookingId).success || !newEnd) return { error: "extensionInvalidDate" };
  if (!allowAttempt(`extension:user:${user.id}`, EXTENSIONS_PER_USER, HOUR_MS)) {
    return { error: "extensionTooManyAttempts" };
  }
  const result = await requestExtension(user.id, bookingId, newEnd, new Date());
  if (!result.ok) return { error: result.error };
  // Accepted at once: the confirmation on a durable medium, like a decision by staff.
  if (result.approved) {
    const { newEndAt, extraCents, booking } = await extensionCustomer(bookingId);
    sendEmailAfterResponse({
      ...extensionDecidedEmail(user.email, emailLocale(user.locale), user.name, true, {
        reference: booking.reference,
        bookingId,
        newEndAt,
        extraCents,
      }),
      bookingId,
      userId: user.id,
    });
  }
  refresh();
  return { sent: true };
}

/** Bound in the page. Sends the customer to the Stripe page that takes an extension's extra amount. */
export async function payExtensionAction(
  bookingId: string,
  extensionId: string,
  pageLocale: string,
) {
  const { user } = await requireUser();
  if (!z.uuid().safeParse(bookingId).success || !z.uuid().safeParse(extensionId).success) return;
  const locale = toLocale(pageLocale);
  let url: string | null = null;
  try {
    url = await startExtensionPayment(user.id, extensionId, locale);
  } catch (e) {
    console.error("[extension] checkout failed:", e instanceof Error ? e.message : e);
  }
  if (url) redirectExternal(url);
  redirect({
    href: { pathname: `/account/bookings/${bookingId}`, query: { payment: "error" } },
    locale,
  });
}

/**
 * The customer signs a condition report from their account (D68), when it was not signed on the
 * agency's device. Bound to the report and its fingerprint; the signer comes from the session.
 */
export async function signReportAction(
  bookingId: string,
  inspectionId: string,
  shownDigest: string,
  _prev: ReportSignState,
  formData: FormData,
): Promise<ReportSignState> {
  const { user } = await requireUser();
  const drawing = parseDrawing(formData.get("drawing"));
  if (!z.uuid().safeParse(bookingId).success || !z.uuid().safeParse(inspectionId).success) {
    return { error: "invalid" };
  }
  if (!drawing) return { error: "invalid" };
  const context = signatureContext(await headers());
  const result = await signInspection(
    bookingId,
    inspectionId,
    { drawing, context, ownerId: user.id },
    shownDigest,
    new Date(),
  );
  if (result === "unavailable") return { error: "invalid" };
  refresh();
  return result === "changed" ? { error: "changed" } : {};
}
