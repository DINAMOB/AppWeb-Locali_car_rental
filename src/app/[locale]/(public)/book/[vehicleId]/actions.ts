"use server";

import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { PERIOD_PARAMS } from "@/lib/booking-link";
import { parseRentalSearch } from "@/lib/rental-search";
import { readTermsAcceptance } from "@/lib/terms";
import { requireUser } from "@/server/auth";
import { createBooking, type BookingError } from "@/server/bookings";
import { sendEmailAfterResponse } from "@/server/email";
import { bookingReceivedEmail, emailLocale } from "@/server/email-templates";

/** Translation keys under Booking.errors. */
export type BookingFormError = BookingError | "invalidForm" | "termsRequired";
export type BookingFormState = { error?: BookingFormError };

/**
 * The customer orders (PENDING, total paid at the counter). Bound to the vehicle id and the
 * page locale. Everything is re-read here: the user comes from the session, the period from the
 * form is parsed again, the price is computed by createBooking from the database and only
 * compared with the one the summary showed.
 */
export async function createBookingAction(
  vehicleId: string,
  pageLocale: string,
  _prev: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  const { user } = await requireUser();
  const now = new Date();
  const field = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : undefined;
  };
  const search = parseRentalSearch(
    Object.fromEntries(PERIOD_PARAMS.map((key) => [key, field(key)])),
    now,
  );
  if (search.kind === "none") return { error: "invalidForm" };
  if (search.kind === "invalid") {
    return { error: search.error === "startInPast" ? "startInPast" : "invalidDates" };
  }
  const terms = readTermsAcceptance(formData, now);
  if (!terms) return { error: "termsRequired" };
  const expectedTotalCents = Number(field("expectedTotalCents"));
  if (!Number.isInteger(expectedTotalCents)) return { error: "invalidForm" };

  // The contract is frozen in the request language: the one the customer read the summary
  // and the terms in when ticking the box (not the stored User.locale, which may differ).
  const locale = toLocale(pageLocale);
  const result = await createBooking(
    user.id,
    vehicleId,
    { start: search.start, end: search.end },
    expectedTotalCents,
    terms,
    locale,
    now,
  );
  if (!result.ok) return { error: result.error };

  // Confirmation on a durable medium (art. L221-13), in the customer's language.
  const { user: customer, ...booking } = result.booking;
  sendEmailAfterResponse(
    bookingReceivedEmail(customer.email, emailLocale(customer.locale), customer.name, booking),
  );
  return redirect({
    href: { pathname: `/account/bookings/${booking.id}`, query: { booked: "1" } },
    locale,
  });
}
