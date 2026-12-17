"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { toLocale } from "@/i18n/routing";
import { redirect } from "@/i18n/navigation";
import type { SignContractState } from "@/components/sign-contract-form";
import { isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { sendSignedContract } from "@/server/booking-documents";
import { signContract, signatureContext } from "@/server/contracts";
import { parseDrawing } from "@/lib/signature-drawing";
import { parseSignerName } from "@/lib/signer-name";

/**
 * Signing from the email link, without an account (D34). Bound to the booking, the link's token
 * and the fingerprint of the contract shown: the token is checked again here, and the signer is
 * the booking's customer, never someone named by the form.
 */
export async function signContractByLinkAction(
  bookingId: string,
  token: string,
  shownDigest: string,
  pageLocale: string,
  _prev: SignContractState,
  formData: FormData,
): Promise<SignContractState> {
  const typed = parseSignerName(formData);
  const drawing = parseDrawing(formData.get("drawing"));
  if (
    !z.uuid().safeParse(bookingId).success ||
    !isValidDocumentToken("contract-sign", bookingId, token, env.BETTER_AUTH_SECRET) ||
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
      ownerId: booking.userId,
      drawing,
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
  // Both sides have signed: the signed contract, as a PDF, by email (D61).
  if (result === "completed") await sendSignedContract(bookingId);
  return redirect({
    href: `/sign/${bookingId}?t=${encodeURIComponent(token)}&signed=1`,
    locale: toLocale(pageLocale),
  });
}
