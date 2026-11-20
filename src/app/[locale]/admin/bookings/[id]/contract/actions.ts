"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import type { AdminActionState } from "@/lib/admin-action";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { parseAmendmentForm, type AmendmentFormError } from "@/lib/contract-amendment";
import { amendContract, signContract, signatureContext } from "@/server/contracts";

/**
 * Bound to a booking and to the fingerprint of the contract shown in the page: staff signs for the
 * agency, under their own name, the version they read.
 */
export async function signContractForAgencyAction(
  bookingId: string,
  shownDigest: string,
): Promise<AdminActionState> {
  const { user } = await requireAdmin("BOOKINGS");
  if (!z.uuid().safeParse(bookingId).success) return { error: "invalidForm" };
  const result = await signContract(
    bookingId,
    { role: "AGENCY", signerId: user.id, signerName: user.name },
    shownDigest,
    signatureContext(await headers()),
    new Date(),
  );
  if (result !== "signed") return { error: "statusChanged" };
  await logAudit(user, { action: "contract.sign", targetType: "booking", targetId: bookingId });
  refresh();
  return {};
}

export type AmendContractState = { error?: AmendmentFormError | "unavailable"; done?: boolean };

/**
 * Adds an amendment (added driver, places, clause) to the contract of the booking. Bound to the
 * booking in the page. The customer and the agency then sign the document again.
 */
export async function amendContractAction(
  bookingId: string,
  _previous: AmendContractState,
  formData: FormData,
): Promise<AmendContractState> {
  const { user } = await requireAdmin("BOOKINGS");
  if (!z.uuid().safeParse(bookingId).success) return { error: "unavailable" };
  const parsed = parseAmendmentForm(formData);
  if ("error" in parsed) return { error: parsed.error };
  const result = await amendContract(bookingId, user, parsed.content);
  if (result !== "amended") return { error: "unavailable" };
  refresh();
  return { done: true };
}
