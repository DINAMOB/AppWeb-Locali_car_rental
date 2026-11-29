"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { SignContractState } from "@/components/sign-contract-form";
import { requireUser } from "@/server/auth";
import { signContract, signatureContext } from "@/server/contracts";

const name = z.string().trim().min(2).max(120);

/**
 * Bound to a booking and to the fingerprint of the contract shown in the page. The signer comes
 * from the session, never from the form.
 */
export async function signContractAction(
  bookingId: string,
  shownDigest: string,
  _prev: SignContractState,
  formData: FormData,
): Promise<SignContractState> {
  const { user } = await requireUser();
  const typed = name.safeParse(formData.get("name"));
  if (
    !z.uuid().safeParse(bookingId).success ||
    !typed.success ||
    formData.get("consent") !== "on"
  ) {
    return { error: "invalid" };
  }
  const result = await signContract(
    bookingId,
    { role: "CUSTOMER", signerId: user.id, signerName: typed.data, ownerId: user.id },
    shownDigest,
    signatureContext(await headers()),
    new Date(),
  );
  if (result === "unavailable") return { error: "invalid" };
  if (result === "changed") {
    refresh(); // shows the amended contract, to be read before signing
    return { error: "changed" };
  }
  // Back to the top of the contract, with "signed" said there (the form is gone).
  return redirect({
    href: `/account/bookings/${bookingId}/contract?signed=1`,
    locale: await getLocale(),
  });
}
