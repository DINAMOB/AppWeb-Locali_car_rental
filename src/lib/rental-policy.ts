/**
 * Commercial rental rules, shown on the home page. Keep them in line with the rental
 * terms (CGL, messages/<locale>.json > Terms) and enforce them in the booking flow.
 */
export const RENTAL_POLICY = {
  minDriverAge: 22,
  minLicenseYears: 3,
  bookingFeeCents: 0,
  unlimitedMileage: true,
  /** Days after the order during which a customer can ask for an offer that came out since. */
  offerRequestDays: 14,
} as const;
