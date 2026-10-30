/**
 * Commercial rental rules, shown on the home page. Keep them in line with the rental
 * terms (CGL, messages/<locale>.json > Terms) and enforce them in the booking flow.
 */
export const RENTAL_POLICY = {
  minDriverAge: 22,
  minLicenseYears: 3,
  bookingFeeCents: 0,
  unlimitedMileage: true,
} as const;
