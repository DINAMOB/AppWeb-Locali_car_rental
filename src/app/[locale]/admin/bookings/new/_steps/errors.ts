import { getTranslations } from "next-intl/server";
import type { BookingFormError } from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import { RENTAL_POLICY } from "@/lib/rental-policy";

/** Errors the order button may get back (createAgencyBookingAction), shown under it. */
export const BOOKING_FORM_ERRORS = [
  "invalidDeliveryFee",
  "invalidForm",
  "termsRequired",
  "vehicleNotFound",
  "invalidDates",
  "startInPast",
  "unavailable",
  "priceChanged",
  "profileIncomplete",
  "tooYoung",
  "licenseTooRecent",
  "licenseExpired",
  "paperNotStarted",
  "paperTooOld",
  "paperMileage",
  "paperFuel",
  "paperReturnMileage",
  "paperOverlap",
  "invalidRate",
  "rateNoteRequired",
  "partnerMissing",
  "orderNumberRequired",
] as const satisfies readonly BookingFormError[];

/** The message of a booking error, with the age and licence limits it may quote. */
export async function getBookingErrorText() {
  const tb = await getTranslations("Booking");
  return (key: BookingFormError) =>
    tb(`errors.${key}`, {
      age: RENTAL_POLICY.minDriverAge,
      years: RENTAL_POLICY.minLicenseYears,
    });
}
