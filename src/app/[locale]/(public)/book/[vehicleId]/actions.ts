"use server";

import { headers } from "next/headers";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { PERIOD_PARAMS } from "@/lib/booking-link";
import { normalizeDiscountCode } from "@/lib/discount";
import { agencyDay } from "@/lib/driver";
import { parseDriverForm, type DriverFormError } from "@/lib/driver-form";
import { parseRentalSearch } from "@/lib/rental-search";
import { readTermsAcceptance } from "@/lib/terms";
import { getCurrentTerms, getLegalInfo } from "@/server/legal-documents";
import { getSession, requireUser } from "@/server/auth";
import type { AgencyRateError } from "@/lib/agency-rate";
import { createBooking, type BookingError } from "@/server/bookings";
import { sendEmailAfterResponse } from "@/server/email";
import { bookingReceivedEmail, emailLocale } from "@/server/email-templates";
import { parseBookingExtras } from "@/lib/booking-extras";
import { createGuestBooking, type GuestBookingError } from "@/server/guest-booking";
import { allowAttempt, clientIp } from "@/server/rate-limit";
import { alertStaff } from "@/server/staff-alerts";

/** Translation keys under Booking.errors (and Driver.errors for the driver fields). */
export type BookingFormError =
  | BookingError
  | GuestBookingError
  | DriverFormError
  | "invalidForm"
  | "termsRequired"
  | "tooManyAttempts"
  | "emailNotVerified"
  | AgencyRateError
  | "orderNumberRequired"
  | "invalidExtras"
  | "invalidDeliveryFee";
export type BookingFormState = { error?: BookingFormError };

type Order = {
  period: { start: Date; end: Date };
  terms: {
    termsVersion: string;
    termsAcceptedAt: Date;
    promoCode: string | null;
    flightNumber: string | null;
    customerNote: string | null;
  };
  expectedTotalCents: number;
};

/** The order fields every booking form sends: period, terms box, total shown. Parsed again here. */
/** `termsVersion`: the version in force (getCurrentTerms), which the ticked box must match. */
function readOrder(
  formData: FormData,
  now: Date,
  termsVersion: string,
): Order | { error: BookingFormError } {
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
  const terms = readTermsAcceptance(formData, now, termsVersion);
  if (!terms) return { error: "termsRequired" };
  const expectedTotalCents = Number(field("expectedTotalCents"));
  if (!Number.isInteger(expectedTotalCents)) return { error: "invalidForm" };
  // The promo code the summary was priced with (hidden field): createBooking prices the same way.
  const promoCode = normalizeDiscountCode(field("code"));
  const extras = parseBookingExtras(formData);
  if ("error" in extras) return extras;
  return {
    period: { start: search.start, end: search.end },
    terms: { ...terms, promoCode, ...extras },
    expectedTotalCents,
  };
}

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
  // Online bookings need a confirmed address: otherwise throwaway addresses could hold the fleet
  // (decision D23). Guests confirm through their link; the agency books with createBooking.
  if (!user.emailVerified) return { error: "emailNotVerified" };
  const now = new Date();
  const order = readOrder(formData, now, (await getCurrentTerms()).version);
  if ("error" in order) return order;

  // The contract is frozen in the request language: the one the customer read the summary
  // and the terms in when ticking the box (not the stored User.locale, which may differ).
  const locale = toLocale(pageLocale);
  const result = await createBooking(
    user.id,
    vehicleId,
    order.period,
    order.expectedTotalCents,
    order.terms,
    locale,
    now,
  );
  if (!result.ok) return { error: result.error };

  // Confirmation on a durable medium (art. L221-13), in the customer's language.
  const { user: customer, ...booking } = result.booking;
  const seller = await getLegalInfo();
  sendEmailAfterResponse(
    bookingReceivedEmail(
      customer.email,
      emailLocale(customer.locale),
      customer.name,
      booking,
      seller,
    ),
  );
  // The agency signs first (D34): staff who take bookings are told at once (D39).
  alertStaff("newBooking", booking.id);
  return redirect({
    href: { pathname: `/account/bookings/${booking.id}`, query: { booked: "1" } },
    locale,
  });
}

/** Guest bookings per address and quarter of an hour: enough for a family, not for a script. */
const GUEST_ATTEMPTS = 5;
const GUEST_WINDOW_MS = 15 * 60_000;
/** Same email address: twice an hour at most. */
const GUEST_EMAIL_ATTEMPTS = 2;
const GUEST_EMAIL_WINDOW_MS = 60 * 60_000;

/**
 * A visitor without an account orders: name, email and driver details typed on the page. The
 * account is created for them (src/server/guest-booking.ts); the booking is held until they
 * click the link emailed to them. Same checks as any order (price, driver, availability).
 */
export async function createGuestBookingAction(
  vehicleId: string,
  pageLocale: string,
  _prev: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  // Signed in meanwhile (another tab): the page offers the normal order on reload.
  if (await getSession()) return { error: "invalidForm" };
  if (
    !allowAttempt(`guest-booking:${clientIp(await headers())}`, GUEST_ATTEMPTS, GUEST_WINDOW_MS)
  ) {
    return { error: "tooManyAttempts" };
  }
  const now = new Date();
  const order = readOrder(formData, now, (await getCurrentTerms()).version);
  if ("error" in order) return order;
  const driver = parseDriverForm(formData, agencyDay(now));
  if (!driver.ok) return { error: driver.error };

  const locale = toLocale(pageLocale);
  const text = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  // Per address as well as per IP: nobody gets a stream of "booking received" emails.
  const email = text("email").trim().toLowerCase();
  if (!allowAttempt(`guest-email:${email}`, GUEST_EMAIL_ATTEMPTS, GUEST_EMAIL_WINDOW_MS)) {
    return { error: "tooManyAttempts" };
  }
  const createAccount = formData.get("createAccount") === "on";
  const result = await createGuestBooking(
    { name: text("name"), email, createAccount, driver: driver.value, vehicleId, ...order },
    locale,
    now,
  );
  if (!result.ok) return { error: result.error };

  const { user: customer, ...booking } = result.booking;
  const seller = await getLegalInfo();
  sendEmailAfterResponse(
    bookingReceivedEmail(customer.email, locale, customer.name, booking, seller),
  );
  // Staff are told when the link is clicked (confirmBookingByLink, onPasswordReset), not before.
  return redirect({
    href: {
      pathname: "/book/received",
      query: { reference: booking.reference, ...(createAccount && { account: "1" }) },
    },
    locale,
  });
}
