/**
 * Commercial rental rules, shown on the home page. Keep them in line with the rental
 * terms (CGL, messages/<locale>.json > Terms) and enforce them in the booking flow.
 */
export const RENTAL_POLICY = {
  /** Below either one, a driver is "young": refused, unless the car has a young driver deposit. */
  minDriverAge: 22,
  minLicenseYears: 3,
  /** Never rented below these, whatever the deposit. To confirm with the insurer. */
  youngDriverMinAge: 21,
  youngDriverMinLicenseYears: 1,
  bookingFeeCents: 0,
  unlimitedMileage: true,
  /** A customer can ask for an offer that came out since their order until this long before pick-up. */
  offerRequestDaysBeforeStart: 14,
  /**
   * An extension the customer asks for is accepted at once when the car is free on the added days
   * (the database still decides). False: staff answers each request.
   */
  autoApproveExtensions: true,
  /**
   * Bookings a customer may hold at once while they wait for their deposit (PENDING): fake
   * orders cannot block the fleet. Bookings taken by the agency are not counted against it.
   */
  maxPendingBookings: 3,
  /** CGL art. 11: a booking is held this long after the planned pick-up, then it is a no-show. */
  noShowGraceHours: 1,
  /** CGL art. 11: the customer cancels at the latest this long before the pick-up… */
  cancellationNoticeHours: 24,
  /** …and owes this share of the total booking amount. */
  cancellationFeePercent: 30,
} as const;
