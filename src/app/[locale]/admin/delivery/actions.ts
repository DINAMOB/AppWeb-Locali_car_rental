"use server";

import { refresh } from "next/cache";
import { MAX_FLAT_FEE_CENTS, MAX_RATE_PER_KM_CENTS, readDeliveryFee } from "@/lib/delivery-fee";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { saveDeliverySettings } from "@/server/delivery";

export type DeliverySettingsState = { error?: "invalid"; saved?: boolean };

/** Delivery prices (D38): the PAYMENTS right, like the partner's rate. New bookings only. */
export async function saveDeliverySettingsAction(
  _prev: DeliverySettingsState,
  formData: FormData,
): Promise<DeliverySettingsState> {
  const { user } = await requireAdmin("PAYMENTS");
  const text = (key: string) => {
    const v = formData.get(key);
    return typeof v === "string" ? v : undefined;
  };
  const rate = readDeliveryFee(text("ratePerKm"));
  const flat = readDeliveryFee(text("flatFee"));
  const nightRate = readDeliveryFee(text("nightRatePerKm"));
  const nightFlat = readDeliveryFee(text("nightFlatFee"));
  const ok = (v: unknown, max: number): v is number => typeof v === "number" && v <= max;
  if (
    !ok(rate, MAX_RATE_PER_KM_CENTS) ||
    !ok(flat, MAX_FLAT_FEE_CENTS) ||
    !ok(nightRate, MAX_RATE_PER_KM_CENTS) ||
    !ok(nightFlat, MAX_FLAT_FEE_CENTS)
  ) {
    return { error: "invalid" };
  }
  const settings = {
    ratePerKmCents: rate,
    flatFeeCents: flat,
    nightRatePerKmCents: nightRate,
    nightFlatFeeCents: nightFlat,
  };
  await saveDeliverySettings(settings);
  await logAudit(user, { action: "site.delivery", targetType: "site", details: settings });
  refresh();
  return { saved: true };
}
