"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth";
import { requestDiscount } from "@/server/discount-requests";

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
