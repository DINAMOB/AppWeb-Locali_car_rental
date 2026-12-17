"use server";

import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import type { AdminFormState } from "@/lib/admin-action";
import { parseTemplateForm, type TemplateFormError } from "@/lib/document-template";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { resendBookingDocuments, sendPartnerInvoice } from "@/server/booking-documents";
import { publishDocumentTemplate } from "@/server/document-templates";
import { prisma } from "@/lib/prisma";

// Admin documents space (/admin/documents, LEGAL right, D61): publish a new version of the
// look and wording of the PDFs, send a booking's document again. Issued documents are never
// edited here: an invoice is corrected by a credit note, a contract by an amendment.

export type PublishTemplateState = { error?: TemplateFormError };

const TABS = ["look", "contract"] as const;

/** A new version, complete (both tabs' fields): in force at once for new documents. */
export async function publishDocumentTemplateAction(
  pageLocale: string,
  _previous: PublishTemplateState,
  formData: FormData,
): Promise<PublishTemplateState> {
  const { user } = await requireAdmin("LEGAL");
  const parsed = parseTemplateForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  await publishDocumentTemplate(user, parsed.content, parsed.note);
  const tab = TABS.find((t) => t === formData.get("tab")) ?? "look";
  redirect({ href: `/admin/documents?tab=${tab}&saved=1`, locale: toLocale(pageLocale) });
  return {};
}

const WHAT = ["contract", "invoice", "partnerInvoice"] as const;

/**
 * Sends a booking's document again with its PDF: the contract or the invoice to the customer,
 * the courtesy car's invoice to the partner. Audit line: who sent what.
 */
export async function resendDocumentAction(
  bookingId: string,
  what: (typeof WHAT)[number],
  pageLocale: string,
): Promise<AdminFormState> {
  const { user } = await requireAdmin("LEGAL");
  if (!z.uuid().safeParse(bookingId).success || !WHAT.includes(what)) {
    return { error: "invalidForm" };
  }
  if (what === "partnerInvoice") {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: { billedToPartner: true },
    });
    if (!booking?.billedToPartner) return { error: "nothingToSend" };
    if (!(await sendPartnerInvoice(bookingId, toLocale(pageLocale)))) {
      return { error: "nothingToSend" };
    }
  } else {
    const result = await resendBookingDocuments(bookingId, what);
    if ("error" in result) return { error: result.error };
  }
  await logAudit(user, {
    action: "documents.resend",
    targetType: "booking",
    targetId: bookingId,
    details: { what },
  });
  return { done: true };
}
