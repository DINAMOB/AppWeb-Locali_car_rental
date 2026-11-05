"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { redirect as redirectExternal } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireUser } from "@/server/auth";
import { startDepositHold } from "@/server/deposits";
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

/** Bound in the page. Sends the customer to the Stripe page that holds the deposit on their card. */
export async function holdDepositAction(bookingId: string, pageLocale: string) {
  const { user } = await requireUser();
  if (!z.uuid().safeParse(bookingId).success) return;
  const locale = toLocale(pageLocale);
  let url: string | null = null;
  try {
    url = await startDepositHold(user.id, bookingId, locale, new Date());
  } catch (e) {
    console.error("[deposit] checkout failed:", e instanceof Error ? e.message : e);
  }
  // External address: next/navigation, the localised redirect only knows the site's own pages.
  if (url) redirectExternal(url);
  redirect({
    href: { pathname: `/account/bookings/${bookingId}`, query: { deposit: "error" } },
    locale,
  });
}
