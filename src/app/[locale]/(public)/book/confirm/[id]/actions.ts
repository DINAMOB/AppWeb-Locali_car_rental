"use server";

import { toLocale } from "@/i18n/routing";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { confirmBookingByLink } from "@/server/booking-confirmation";
import { alertStaff } from "@/server/staff-alerts";

/**
 * The visitor clicks "Confirm" on the page opened from the email (D37). Bound to the booking and
 * the link's token, checked again here: the id alone confirms nothing.
 */
export async function confirmBookingByLinkAction(
  bookingId: string,
  token: string,
  pageLocale: string,
) {
  const locale = toLocale(pageLocale);
  if (
    !z.uuid().safeParse(bookingId).success ||
    !isValidDocumentToken("booking-confirm", bookingId, token, env.BETTER_AUTH_SECRET)
  ) {
    return redirect({ href: "/", locale });
  }
  const result = await confirmBookingByLink(bookingId, new Date());
  // "toApprove": a night booking, staff are asked to accept it (D62).
  if (result === "confirmed" || result === "toApprove") alertStaff("newBooking", bookingId);
  return redirect({
    href: `/book/confirm/${bookingId}?t=${encodeURIComponent(token)}&result=${result}`,
    locale,
  });
}
