"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { toLocale } from "@/i18n/routing";
import { redirect } from "@/i18n/navigation";
import type { SignContractState } from "@/components/sign-contract-form";
import { requireUser } from "@/server/auth";
import { sendSignedContract } from "@/server/booking-documents";
import { signContract, signatureContext } from "@/server/contracts";
import { parseDrawing } from "@/lib/signature-drawing";
import { parseSignerName } from "@/lib/signer-name";

/**
 * Bound to a booking and to the fingerprint of the contract shown in the page. The signer comes
 * from the session, never from the form.
 */
export async function signContractAction(
  bookingId: string,
  shownDigest: string,
  pageLocale: string,
  _prev: SignContractState,
  formData: FormData,
): Promise<SignContractState> {
  const { user } = await requireUser();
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
  const result = await signContract(
    bookingId,
    { role: "CUSTOMER", signerId: user.id, signerName: typed, ownerId: user.id, drawing },
    shownDigest,
    signatureContext(await headers()),
    new Date(),
  );
  if (result === "unavailable") return { error: "invalid" };
  if (result === "changed") {
    refresh(); // shows the amended contract, to be read before signing
    return { error: "changed" };
  }
  // Both sides have signed: the signed contract, as a PDF, by email (D61).
  if (result === "completed") await sendSignedContract(bookingId);
  // Back to the top of the contract, with "signed" said there (the form is gone).
  return redirect({
    href: `/account/bookings/${bookingId}/contract?signed=1`,
    locale: toLocale(pageLocale),
  });
}
