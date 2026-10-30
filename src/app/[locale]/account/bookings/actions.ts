"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { parseStars } from "@/lib/rating";
import { requireUser } from "@/server/auth";
import { rateBooking } from "@/server/ratings";

export type RateState = { error?: "notRateable"; saved?: boolean };

/** Bound to one booking id in the page; the user comes from the session. */
export async function rateBookingAction(
  bookingId: string,
  _prev: RateState,
  formData: FormData,
): Promise<RateState> {
  const { user } = await requireUser();
  const stars = parseStars(formData.get("stars"));
  // A malformed id would make Postgres throw: treat it like any other refusal.
  if (stars === null || !z.uuid().safeParse(bookingId).success) return { error: "notRateable" };

  const result = await rateBooking(user.id, bookingId, stars, new Date());
  if (!result.ok) return { error: result.error };
  refresh(); // re-render the list with the new rating
  return { saved: true };
}
