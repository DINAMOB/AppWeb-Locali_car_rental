import "server-only";
import { headers } from "next/headers";
import type { Locale } from "@/i18n/routing";
import { hasRealEmail } from "@/lib/client-email";
import { prisma } from "@/lib/prisma";
import { logAudit } from "./audit";
import { getContract, signatureContext, signContract } from "./contracts";
import { sendEmailAfterResponse } from "./email";
import { contractToSignEmail, emailLocale, partnerInvoiceEmail } from "./email-templates";
import { getServicePartner } from "./service-partner";
import { getAgencySignature } from "./site-settings";

// What goes out for a booking once staff has done their part: Locali's signature on the
// contract, the customer's link to sign it, the partner's invoice (D34, D40). Callers have run
// requireAdmin.

/** Locali's signature on the contract; nothing when the owner has not drawn it yet. */
export async function signForAgency(bookingId: string, admin: { id: string; name: string }) {
  const [signature, file] = await Promise.all([getAgencySignature(), getContract(bookingId)]);
  if (!signature || !file?.canSign || !file.digest || file.signatures.agency) return;
  const result = await signContract(
    bookingId,
    { role: "AGENCY", signerId: admin.id, signerName: admin.name, drawing: signature.drawing },
    file.digest,
    signatureContext(await headers()),
    new Date(),
  );
  if (result === "signed") {
    await logAudit(admin, { action: "contract.sign", targetType: "booking", targetId: bookingId });
  }
}

/** The customer's turn by email (email n°1, D34): a link that opens the contract to sign, no account. */
export async function sendSignLink(bookingId: string) {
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
 * Everything for the partner at once (email n°2), only when the rental ends (the reception): one
 * link opening the invoice, the signed contract and the scanned order form. Again when corrected.
 */
export async function sendPartnerInvoice(bookingId: string, locale: Locale) {
  const [partner, booking] = await Promise.all([
    getServicePartner(),
    prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        reference: true,
        serviceOrderNumber: true,
        partnerVehiclePlate: true,
        driverName: true,
        user: { select: { name: true } },
        invoices: {
          where: { kind: "INVOICE", extensionId: null, voidedAt: null },
          select: { id: true, number: true, totalCents: true },
        },
      },
    }),
  ]);
  const invoice = booking?.invoices[0];
  if (!partner || !booking || !invoice) return;
  sendEmailAfterResponse(
    partnerInvoiceEmail(partner.billingEmail, locale, {
      partner: partner.companyName,
      invoice,
      orderNumber: booking.serviceOrderNumber ?? "",
      plate: booking.partnerVehiclePlate ?? "",
      reference: booking.reference,
      driver: booking.driverName ?? booking.user.name,
    }),
  );
}
