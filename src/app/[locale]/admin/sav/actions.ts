"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { routing } from "@/i18n/routing";
import {
  ORDER_NUMBER_FIELD,
  PLATE_FIELD,
  readOrderNumber,
  readPlate,
  REPAIR_ORDER_FIELD,
} from "@/lib/service-partner";
import { requireAdmin } from "@/server/auth";
import { sendPartnerInvoice, sendSignLink, signForAgency } from "@/server/booking-documents";
import { confirmPartnerOrder, isPartnerOrderPending, keepOrderScan } from "@/server/sav";
import { deleteScan } from "@/server/scans";

export type PartnerOrderState = {
  error?:
    "orderNumberRequired" | "plateRequired" | "repairOrderRequired" | "notPending" | "scanRefused";
  done?: boolean;
};

/**
 * Bound to a courtesy booking waiting for its order form (D40): number and plate checked by
 * staff (the repair-order number too), the booking is confirmed, signed for the agency and its contract sent to the customer.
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
  const repairOrder = readOrderNumber(value(REPAIR_ORDER_FIELD));
  if (!repairOrder) return { error: "repairOrderRequired" };
  // The photo first: once confirmed, the booking leaves this form and a refusal would go unseen.
  // Refused, nothing is confirmed; staff take it again or validate without it. Already confirmed
  // or cancelled (another tab): no photo kept, and one kept meanwhile is removed again.
  if (!(await isPartnerOrderPending(bookingId))) return { error: "notPending" };
  const scan = await keepOrderScan(user, bookingId, formData);
  if (!scan.ok) return { error: "scanRefused" };
  const order = { orderNumber, plate, repairOrder };
  const result = await confirmPartnerOrder(user, bookingId, order, new Date());
  if (result === "notPending") {
    if (scan.scanId) await deleteScan(scan.scanId);
    return { error: "notPending" };
  }
  if (result === "invoiced") {
    // The car is back: its invoice goes to the partner, as at a reception (agency's language).
    await sendPartnerInvoice(bookingId, routing.defaultLocale);
  } else {
    await signForAgency(bookingId, user);
    await sendSignLink(bookingId);
  }
  refresh();
  return { done: true };
}
