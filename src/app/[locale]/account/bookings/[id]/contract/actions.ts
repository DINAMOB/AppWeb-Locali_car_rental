"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import type { SignContractState } from "@/components/sign-contract-form";
import { requireUser } from "@/server/auth";
import { signContract, signatureContext } from "@/server/contracts";

const name = z.string().trim().min(2).max(120);

/** Bound to a booking in the page. The signer comes from the session, never from the form. */
export async function signContractAction(
  bookingId: string,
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
    return { error: true };
  }
  const signed = await signContract(
    bookingId,
    { role: "CUSTOMER", signerId: user.id, signerName: typed.data, ownerId: user.id },
    signatureContext(await headers()),
    new Date(),
  );
  if (!signed) return { error: true };
  refresh();
  return {};
}
