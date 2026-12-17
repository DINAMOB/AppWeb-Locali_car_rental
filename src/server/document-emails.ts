import "server-only";
import type { Locale } from "@/i18n/routing";
import type { EmailAttachment } from "./email";
import {
  renderBookingTermsPdf,
  renderContractPdf,
  renderInvoicePdf,
  type PdfFile,
} from "./pdf/render";

// The PDFs that go with an email (D61), as lazy builders: sendEmail runs them just before
// sending, after the response, and sends without them if they fail (src/server/email.ts).
// Callers only attach documents of the recipient's own booking.

const asAttachment = ({ filename, content }: PdfFile): EmailAttachment => ({
  filename,
  content,
  contentType: "application/pdf",
});

/**
 * The contract with its amendments and signatures, in its own language. Always the "email"
 * variant: no licence, identity number or birth date in an email (docs/legal.md).
 */
export const contractAttachment = (bookingId: string) => async () => [
  asAttachment(await renderContractPdf(bookingId, { variant: "email" })),
];

/** Invoices or credit notes, in that order, in the recipient's language. */
export const invoiceAttachments = (invoiceIds: string[], locale: Locale) => async () =>
  (await Promise.all(invoiceIds.map((id) => renderInvoicePdf(id, locale)))).map(asAttachment);

/** The terms accepted with the booking (frozen in its contract), in the contract's language. */
export const termsAttachment = (bookingId: string) => async () => [
  asAttachment(await renderBookingTermsPdf(bookingId)),
];
