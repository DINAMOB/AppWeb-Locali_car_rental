"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { SignContractState } from "@/components/sign-contract-form";
import { isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { signContract, signatureContext } from "@/server/contracts";

const name = z.string().trim().min(2).max(120);

/**
 * Signing from the email link, without an account (D34). Bound to the booking, the link's token
 * and the fingerprint of the contract shown: the token is checked again here, and the signer is
 * the booking's customer, never someone named by the form.
 */
export async function signContractByLinkAction(
  bookingId: string,
  token: string,
  shownDigest: string,
  _prev: SignContractState,
  formData: FormData,
): Promise<SignContractState> {
  const typed = name.safeParse(formData.get("name"));
  if (
    !z.uuid().safeParse(bookingId).success ||
    !isValidDocumentToken("contract-sign", bookingId, token, env.BETTER_AUTH_SECRET) ||
    !typed.success ||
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
      signerName: typed.data,
      ownerId: booking.userId,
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
  return redirect({
    href: `/sign/${bookingId}?t=${encodeURIComponent(token)}&signed=1`,
    locale: await getLocale(),
  });
}
