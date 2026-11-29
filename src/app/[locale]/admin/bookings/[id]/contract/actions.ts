"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { AdminActionState } from "@/lib/admin-action";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { parseAmendmentForm, type AmendmentFormError } from "@/lib/contract-amendment";
import { amendContract, getContract, signContract, signatureContext } from "@/server/contracts";
import { prisma } from "@/lib/prisma";
import { hasRealEmail } from "@/lib/client-email";
import { sendEmailAfterResponse } from "@/server/email";
import { contractToSignEmail, emailLocale } from "@/server/email-templates";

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
  // The customer's turn (email n°1, D34): a link that opens this contract to sign, no account.
  const [file, booking] = await Promise.all([
    getContract(bookingId),
    prisma.booking.findUnique({
      where: { id: bookingId },
      select: { reference: true, user: { select: { email: true, name: true, locale: true } } },
    }),
  ]);
  if (file && booking && !file.signatures.customer && hasRealEmail(booking.user.email)) {
    sendEmailAfterResponse(
      contractToSignEmail(booking.user.email, emailLocale(booking.user.locale), booking.user.name, {
        id: bookingId,
        reference: booking.reference,
      }),
    );
  }
  return redirect({
    href: `/admin/bookings/${bookingId}/contract?signed=1`,
    locale: await getLocale(),
  });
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
