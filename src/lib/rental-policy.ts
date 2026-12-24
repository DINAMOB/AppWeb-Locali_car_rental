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
   * Online bookings one customer may have to come at once (confirmed, or waiting for nothing but
   * the pick-up): since D32 they are confirmed at once and never lapse, so one account cannot
   * hold the fleet. Bookings taken by the agency are not counted (src/lib/online-booking-limits.ts).
   */
  maxUpcomingOnlineBookings: 3,
  /** Longest rental ordered online; longer ones are agreed with the agency. */
  maxOnlineRentalDays: 60,
  /** How far ahead a pick-up may be ordered online. */
  onlineHorizonMonths: 12,
  /**
   * Agency hours between which an online pick-up or return must be accepted by staff (D62): from
   * nightStartHour, up to nightEndHour the next morning (src/lib/night-hours.ts).
   */
  nightStartHour: 19,
  nightEndHour: 7,
  /**
   * Time staff has to accept or refuse a night booking (D62), from the request: the order, or the
   * click on the emailed link of a booking made without an account. Then it is cancelled.
   */
  nightApprovalMinutes: 60,
  /** CGL art. 11: a booking is held this long after the planned pick-up, then it is a no-show. */
  noShowGraceHours: 1,
  /** CGL art. 11: the customer cancels at the latest this long before the pick-up… */
  cancellationNoticeHours: 24,
  /** …and owes this share of the total booking amount. */
  cancellationFeePercent: 30,
} as const;
