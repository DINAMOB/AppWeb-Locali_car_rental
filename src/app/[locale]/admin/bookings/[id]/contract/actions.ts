"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { toLocale } from "@/i18n/routing";
import { redirect } from "@/i18n/navigation";
import type { AdminFormState } from "@/lib/admin-action";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { parseAmendmentForm, type AmendmentFormError } from "@/lib/contract-amendment";
import { amendContract, getContract, signContract, signatureContext } from "@/server/contracts";
import { prisma } from "@/lib/prisma";
import { hasRealEmail } from "@/lib/client-email";
import { sendEmailAfterResponse } from "@/server/email";
import { contractToSignEmail, emailLocale } from "@/server/email-templates";
import { parseDrawing } from "@/lib/signature-drawing";
import { getAgencySignature } from "@/server/site-settings";
import { parseSignerName } from "@/lib/signer-name";
import type { SignContractState } from "@/components/sign-contract-form";

/** "changed": an amendment arrived meanwhile; "invalid": no drawing, or the contract cannot be signed. */
export type AgencySignState = { error?: "invalid" | "changed" };

/** The customer's turn by email (email n°1, D34): a link that opens the contract to sign, no account. */
async function sendSignLink(bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { reference: true, user: { select: { email: true, name: true, locale: true } } },
  });
  if (!booking || !hasRealEmail(booking.user.email)) return;
  sendEmailAfterResponse(
    contractToSignEmail(booking.user.email, emailLocale(booking.user.locale), booking.user.name, {
      id: bookingId,
      reference: booking.reference,
    }),
  );
}

/**
 * Bound to a booking and to the fingerprint of the contract shown in the page: staff signs for the
 * agency, under their own name, with a drawn signature, the version they read. Then the customer's
 * turn, as staff chose (owner request): the link by email, or on site, on this device.
 */
export async function signContractForAgencyAction(
  bookingId: string,
  shownDigest: string,
  pageLocale: string,
  _prev: AgencySignState,
  formData: FormData,
): Promise<AgencySignState> {
  const { user } = await requireAdmin("BOOKINGS");
  // Locali's signature when the owner has drawn it, else the one drawn on the page.
  const drawing = (await getAgencySignature())?.drawing ?? parseDrawing(formData.get("drawing"));
  if (!z.uuid().safeParse(bookingId).success || !drawing) return { error: "invalid" };
  const result = await signContract(
    bookingId,
    { role: "AGENCY", signerId: user.id, signerName: user.name, drawing },
    shownDigest,
    signatureContext(await headers()),
    new Date(),
  );
  if (result === "changed") {
    refresh();
    return { error: "changed" };
  }
  if (result !== "signed") return { error: "invalid" };
  await logAudit(user, { action: "contract.sign", targetType: "booking", targetId: bookingId });
  const locale = toLocale(pageLocale);
  if (formData.get("next") === "onsite") {
    return redirect({ href: `/admin/bookings/${bookingId}/contract/on-site`, locale });
  }
  const file = await getContract(bookingId);
  if (file && !file.signatures.customer) await sendSignLink(bookingId);
  return redirect({ href: `/admin/bookings/${bookingId}/contract?signed=1`, locale });
}

/** The agency has signed, the customer not yet: the link sent again (lost or old email). */
export async function resendSignLinkAction(bookingId: string): Promise<AdminFormState> {
  const { user } = await requireAdmin("BOOKINGS");
  if (!z.uuid().safeParse(bookingId).success) return { error: "invalidForm" };
  const file = await getContract(bookingId);
  if (!file?.canSign || file.signatures.customer) return { error: "statusChanged" };
  await sendSignLink(bookingId);
  await logAudit(user, { action: "contract.link", targetType: "booking", targetId: bookingId });
  return { done: true };
}

/**
 * The customer signs on the agency's device (owner request), handed over by the staff member signed
 * in: the signer is the booking's customer, never someone named by the form; the staff member is
 * kept as the witness. Name typed, consent ticked and signature drawn by the customer.
 */
export async function signContractOnSiteAction(
  bookingId: string,
  shownDigest: string,
  pageLocale: string,
  _prev: SignContractState,
  formData: FormData,
): Promise<SignContractState> {
  const { user } = await requireAdmin("BOOKINGS");
  const typed = parseSignerName(formData);
  const drawing = parseDrawing(formData.get("drawing"));
  if (
    !z.uuid().safeParse(bookingId).success ||
    !typed ||
    !drawing ||
    formData.get("consent") !== "on"
  ) {
    return { error: "invalid" };
  }
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { userId: true },
  });
  if (!booking) return { error: "invalid" };
  const result = await signContract(
    bookingId,
    {
      role: "CUSTOMER",
      signerId: booking.userId,
      signerName: typed,
      drawing,
      witnessName: user.name,
    },
    shownDigest,
    signatureContext(await headers()),
    new Date(),
  );
  if (result === "unavailable") return { error: "invalid" };
  if (result === "changed") {
    refresh();
    return { error: "changed" };
  }
  await logAudit(user, {
    action: "contract.signOnSite",
    targetType: "booking",
    targetId: bookingId,
  });
  return redirect({
    href: `/admin/bookings/${bookingId}/contract?signed=1`,
    locale: toLocale(pageLocale),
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
