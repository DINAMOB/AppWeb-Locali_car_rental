"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { ORDER_NUMBER_FIELD, PLATE_FIELD, readOrderNumber, readPlate } from "@/lib/service-partner";
import { requireAdmin } from "@/server/auth";
import { sendSignLink, signForAgency } from "@/server/booking-documents";
import { confirmPartnerOrder, keepOrderScan } from "@/server/sav";

export type PartnerOrderState = {
  error?: "orderNumberRequired" | "plateRequired" | "notPending" | "scanRefused";
  done?: boolean;
};

/**
 * Bound to a courtesy booking waiting for its order form (D40): number and plate checked by
 * staff, the booking is confirmed, signed for the agency and its contract sent to the customer.
 */
export async function confirmPartnerOrderAction(
  bookingId: string,
  _prev: PartnerOrderState,
  formData: FormData,
): Promise<PartnerOrderState> {
  const { user } = await requireAdmin("BOOKINGS");
  if (!z.uuid().safeParse(bookingId).success) return { error: "notPending" };
  const value = (name: string) => {
    const v = formData.get(name);
    return typeof v === "string" ? v : undefined;
  };
  const orderNumber = readOrderNumber(value(ORDER_NUMBER_FIELD));
  if (!orderNumber) return { error: "orderNumberRequired" };
  const plate = readPlate(value(PLATE_FIELD));
  if (!plate) return { error: "plateRequired" };
  const result = await confirmPartnerOrder(user, bookingId, { orderNumber, plate });
  if (result !== "confirmed") return { error: "notPending" };
  const kept = await keepOrderScan(user, bookingId, formData);
  await signForAgency(bookingId, user);
  await sendSignLink(bookingId);
  refresh();
  return kept ? { done: true } : { error: "scanRefused" };
}
