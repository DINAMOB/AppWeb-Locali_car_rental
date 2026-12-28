import "server-only";
import { headers } from "next/headers";
import type { Locale } from "@/i18n/routing";
import { hasRealEmail } from "@/lib/client-email";
import { prisma } from "@/lib/prisma";
import { logAudit } from "./audit";
import { getContract, signatureContext, signContract } from "./contracts";
import { contractAttachment, invoiceAttachments, orderScanAttachments } from "./document-emails";
import { sendEmailAfterResponse, sendEmailsAfterResponse, type EmailAttachment } from "./email";
import {
  contractSignedEmail,
  contractToSignEmail,
  customerInvoiceEmail,
  emailLocale,
  partnerInvoiceEmail,
} from "./email-templates";
import { getServicePartner } from "./service-partner";
import { getAgencySignature } from "./site-settings";

// What goes out for a booking once staff has done their part: Locali's signature on the
// contract, the customer's link to sign it, the signed contract, the invoices (D34, D40), each
// with its PDF attached (D61). Callers have run requireAdmin, or checked the signer's link.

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
  if (result === "signed" || result === "completed") {
    await logAudit(admin, { action: "contract.sign", targetType: "booking", targetId: bookingId });
  }
  if (result === "completed") await sendSignedContract(bookingId);
}

/** The customer's turn by email (email n°1, D34): a link that opens the contract to sign, no account. */
export async function sendSignLink(bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { reference: true, user: { select: { email: true, name: true, locale: true } } },
  });
  if (!booking || !hasRealEmail(booking.user.email)) return;
  sendEmailAfterResponse({
    ...contractToSignEmail(
      booking.user.email,
      emailLocale(booking.user.locale),
      booking.user.name,
      {
        id: bookingId,
        reference: booking.reference,
      },
    ),
    bookingId,
    // The contract as it stands, signed by the agency (D61): what the link opens.
    attachments: contractAttachment(bookingId),
  });
}

/**
 * Several builders as one; only the first (the email's own document) is needed: a failing extra
 * one is left out, its link stays in the email.
 */
function together(
  main: () => Promise<EmailAttachment[]>,
  ...extra: (() => Promise<EmailAttachment[]>)[]
): () => Promise<EmailAttachment[]> {
  return async () => {
    const [first, ...rest] = await Promise.allSettled([main(), ...extra.map((f) => f())]);
    if (first!.status === "rejected") throw first!.reason;
    return [first!.value, ...rest.map((r) => (r.status === "fulfilled" ? r.value : []))].flat();
  };
}

/**
 * Both sides have signed (signContract returned "completed"): the signed contract, amendments
 * included, to the customer as a PDF (D61). Nothing for an archived account or no address.
 */
export async function sendSignedContract(bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      reference: true,
      billedToPartner: true,
      user: { select: { email: true, name: true, locale: true, deletedAt: true } },
      invoices: {
        where: { kind: "INVOICE", extensionId: null, voidedAt: null },
        select: { id: true },
      },
    },
  });
  if (!booking || booking.user.deletedAt || !hasRealEmail(booking.user.email)) return;
  const locale = emailLocale(booking.user.locale);
  // Owner request 2026-12-24: outside the SAV the customer gets contract + invoice, once the
  // invoice exists (it is issued at the payment, at the pick-up). A courtesy car: contract only.
  const invoice = booking.billedToPartner ? undefined : booking.invoices[0];
  sendEmailAfterResponse({
    ...contractSignedEmail(
      booking.user.email,
      emailLocale(booking.user.locale),
      booking.user.name,
      { id: bookingId, reference: booking.reference },
    ),
    bookingId,
    attachments: invoice
      ? together(contractAttachment(bookingId), invoiceAttachments([invoice.id], locale))
      : contractAttachment(bookingId),
  });
}

/**
 * The booking's invoice, with the contract link, to the customer's address (if they have one),
 * the PDF attached (D61). After a correction (D36) the credit note goes with it. A courtesy car
 * is billed to the partner (sendPartnerInvoice). Returns whether an email was queued.
 */
export async function sendInvoiceToCustomer(
  bookingId: string,
  opts: { creditNoteId?: string } = {},
): Promise<boolean> {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      reference: true,
      billedToPartner: true,
      user: { select: { email: true, name: true, locale: true, deletedAt: true } },
      invoices: {
        where: { kind: "INVOICE", extensionId: null, voidedAt: null },
        select: { id: true, number: true, totalCents: true },
      },
    },
  });
  const invoice = booking?.invoices[0];
  if (!booking || !invoice || booking.billedToPartner || booking.user.deletedAt) return false;
  if (!hasRealEmail(booking.user.email)) return false;
  const locale = emailLocale(booking.user.locale);
  sendEmailAfterResponse({
    ...customerInvoiceEmail(booking.user.email, locale, booking.user.name, {
      invoice,
      bookingId,
      reference: booking.reference,
    }),
    bookingId,
    // With the contract (owner request 2026-12-24: outside the SAV, contract + invoice).
    attachments: together(
      invoiceAttachments(
        opts.creditNoteId ? [invoice.id, opts.creditNoteId] : [invoice.id],
        locale,
      ),
      contractAttachment(bookingId),
    ),
  });
  return true;
}

/**
 * The current invoice to other addresses typed by staff (owner request 2026-12-28), one email
 * each: nobody sees the others. A customer's invoice goes alone, without the contract; the
 * partner's as the partner gets it. The usual recipient gets nothing again. Returns whether it
 * could be sent. Caller has run requireAdmin, checked the addresses and writes the audit line.
 */
export async function sendInvoiceCopies(
  bookingId: string,
  copies: string[],
  pageLocale: Locale,
): Promise<boolean> {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      reference: true,
      billedToPartner: true,
      user: { select: { name: true, locale: true, deletedAt: true } },
      invoices: {
        where: { kind: "INVOICE", extensionId: null, voidedAt: null },
        select: { id: true, number: true, totalCents: true },
      },
    },
  });
  if (booking?.billedToPartner) return sendPartnerInvoice(bookingId, pageLocale, copies);
  const invoice = booking?.invoices[0];
  if (!booking || !invoice || booking.user.deletedAt) return false;
  const locale = emailLocale(booking.user.locale);
  sendEmailsAfterResponse(
    copies.map((to) => ({
      ...customerInvoiceEmail(to, locale, booking.user.name, {
        invoice,
        bookingId,
        reference: booking.reference,
        copy: true,
      }),
      bookingId,
      attachments: invoiceAttachments([invoice.id], locale),
    })),
  );
  return true;
}

export type ResendDocumentResult = { done: true } | { error: "noEmail" | "nothingToSend" };

/**
 * A booking's document sent again to its customer (admin documents space, D61): the contract
 * (the link to sign while the customer has not signed, else the signed contract) or the invoice.
 * Caller has run requireAdmin and writes the audit line.
 */
export async function resendBookingDocuments(
  bookingId: string,
  what: "contract" | "invoice",
): Promise<ResendDocumentResult> {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { billedToPartner: true, user: { select: { email: true, deletedAt: true } } },
  });
  if (!booking) return { error: "nothingToSend" };
  if (booking.user.deletedAt || !hasRealEmail(booking.user.email)) return { error: "noEmail" };
  if (what === "invoice") {
    return (await sendInvoiceToCustomer(bookingId)) ? { done: true } : { error: "nothingToSend" };
  }
  const file = await getContract(bookingId);
  if (!file?.contract?.content) return { error: "nothingToSend" };
  const { customer, agency } = file.signatures;
  // Signed by both: the signed contract. Signed by the agency only: the link to sign (its email
  // says the agency has signed). Otherwise there is nothing the customer can do with it yet.
  if (customer && agency) await sendSignedContract(bookingId);
  else if (agency && !customer && file.canSign) await sendSignLink(bookingId);
  else return { error: "nothingToSend" };
  return { done: true };
}

/**
 * Everything for the partner at once (email n°2), only when the rental ends (the reception): one
 * link opening the invoice, the signed contract and the scanned order form. Again when corrected.
 */
export async function sendPartnerInvoice(
  bookingId: string,
  locale: Locale,
  /** Other addresses instead of the partner's own (sendInvoiceCopies). */
  copies?: string[],
): Promise<boolean> {
  const [partner, booking] = await Promise.all([
    getServicePartner(),
    prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        reference: true,
        serviceOrderNumber: true,
        partnerVehiclePlate: true,
        partnerRepairOrder: true,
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
  if (!partner || !booking || !invoice) return false;
  const emails = (copies ?? [partner.billingEmail]).map((to) => ({
    ...partnerInvoiceEmail(to, locale, {
      partner: partner.companyName,
      invoice,
      orderNumber: booking.serviceOrderNumber ?? "",
      plate: booking.partnerVehiclePlate ?? "",
      repairOrder: booking.partnerRepairOrder,
      reference: booking.reference,
      driver: booking.driverName ?? booking.user.name,
    }),
    bookingId,
    // The invoice, the contract and the photo of the partner's order form (owner request
    // 2026-12-24). The contract in its "email" variant: no licence, identity number or birth date.
    // The customer gets the contract only (sendSignLink, sendSignedContract), never this invoice.
    // The invoice is needed; the contract or the photo failing leaves it alone (their link stays).
    attachments: together(
      invoiceAttachments([invoice.id], locale),
      contractAttachment(bookingId),
      orderScanAttachments(bookingId),
    ),
  }));
  sendEmailsAfterResponse(emails);
  return true;
}

/**
 * Documents of one booking found by its reference (admin documents space, D61): the contract
 * (number, date, current signatures, amendment count) and every invoice and credit note, voided
 * ones included. Caller has run requireAdmin("LEGAL"). Nothing personal beyond the name.
 */
export async function getBookingDocuments(reference: string) {
  const booking = await prisma.booking.findUnique({
    where: { reference },
    select: {
      id: true,
      reference: true,
      billedToPartner: true,
      user: { select: { name: true, email: true, deletedAt: true } },
      invoices: {
        select: {
          id: true,
          number: true,
          kind: true,
          issuedAt: true,
          voidedAt: true,
          extensionId: true,
        },
        orderBy: { issuedAt: "asc" },
      },
    },
  });
  if (!booking) return null;
  const file = await getContract(booking.id);
  const contract = file?.contract?.content
    ? {
        number: file.contract.number,
        createdAt: file.contract.createdAt,
        amendments: file.contract.amendments.length,
        signedByCustomer: !!file.signatures.customer,
        signedByAgency: !!file.signatures.agency,
      }
    : null;
  return {
    id: booking.id,
    reference: booking.reference,
    billedToPartner: booking.billedToPartner,
    customerName: booking.user.name,
    canEmail: !booking.user.deletedAt && hasRealEmail(booking.user.email),
    contract,
    invoices: booking.invoices,
  };
}
