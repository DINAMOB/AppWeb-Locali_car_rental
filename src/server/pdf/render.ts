import "server-only";
import { toLocale, type Locale } from "@/i18n/routing";
import { parseContractContent } from "@/lib/contract";
import { parseInvoiceContent } from "@/lib/invoice";
import { prisma } from "@/lib/prisma";
import { getContract } from "../contracts";
import { parseDocumentTemplate, type TemplateInForce } from "@/lib/document-template";
import { getDocumentTemplateAt, getDocumentTemplateVersion } from "../document-templates";
import { buildContractPdf, buildInvoicePdf, buildTermsPdf, type PdfFile } from "./build";

// PDF of a booking's documents (D61), read from the database: callers have checked who may see
// them (staff route, or the email of the booking's own customer). Each document renders with
// the template version in force at its own date, so an issued PDF never changes.

export { renderSamplePdf, type PdfFile } from "./build";

/** No such document (no contract archived, unreadable content, unknown invoice). */
export class PdfUnavailable extends Error {
  constructor() {
    super("PDF unavailable");
    this.name = "PdfUnavailable";
  }
}

/**
 * The contract of a booking with its amendments and current signatures, in the contract's
 * language by default. "email" (default) leaves out the licence, identity number and birth date.
 */
export async function renderContractPdf(
  bookingId: string,
  opts: { locale?: Locale; variant?: "full" | "email" } = {},
): Promise<PdfFile> {
  const file = await getContract(bookingId);
  const contract = file?.contract;
  if (!file || !contract?.content) throw new PdfUnavailable();
  const template = await contractTemplate(
    contract.content.custom?.templateVersion,
    contract.createdAt,
  );
  return buildContractPdf(
    {
      reference: file.reference,
      billedToPartner: file.billedToPartner,
      contract: { ...contract, content: contract.content },
      discountRequests: file.discountRequests,
      extensions: file.extensions,
      signatures: file.signatures,
    },
    template.content,
    opts.locale ?? toLocale(contract.locale),
    opts.variant ?? "email",
  );
}

/**
 * The template of a contract: the version its clauses and free texts were copied from (schema 9,
 * `custom.templateVersion`), so header, footer and clauses come from one version; older
 * contracts, or one written before any publication, take the version in force at their date.
 */
async function contractTemplate(
  version: number | null | undefined,
  createdAt: Date,
): Promise<TemplateInForce> {
  if (version != null) {
    const row = await getDocumentTemplateVersion(version);
    const content = row && parseDocumentTemplate(row.content);
    if (content) return { version, content };
  }
  return getDocumentTemplateAt(createdAt);
}

/** An invoice or credit note, with the template in force at its issue. */
export async function renderInvoicePdf(invoiceId: string, locale: Locale): Promise<PdfFile> {
  const row = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: { content: true, issuedAt: true },
  });
  if (!row) throw new PdfUnavailable();
  let content;
  try {
    content = parseInvoiceContent(row.content);
  } catch {
    throw new PdfUnavailable();
  }
  const template = await getDocumentTemplateAt(row.issuedAt);
  return buildInvoicePdf(content, template.content, locale);
}

/** The terms frozen in a booking's contract, in the contract's language. */
export async function renderBookingTermsPdf(bookingId: string): Promise<PdfFile> {
  const contract = await prisma.rentalContract.findUnique({
    where: { bookingId },
    select: { content: true, locale: true, createdAt: true },
  });
  const content = contract && parseContractContent(contract.content);
  if (!contract || !content) throw new PdfUnavailable();
  const template = await contractTemplate(content.custom?.templateVersion, contract.createdAt);
  return buildTermsPdf(content.terms, template.content, toLocale(contract.locale));
}
