import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import type { Locale } from "@/i18n/routing";
import type { DocumentTemplateContent } from "@/lib/document-template";
import type { InvoiceContent } from "@/lib/invoice";
import { ContractPdf, type ContractPdfData } from "./contract-pdf";
import { registerPdfFonts } from "./fonts";
import { InvoicePdf } from "./invoice-pdf";
import { sampleContract, sampleInvoice, sampleTerms } from "./samples";
import { TermsPdf } from "./terms-pdf";
import { pdfTranslator } from "./text";

// PDF files from data already loaded (no database here: src/server/pdf/render.ts loads it).

export type PdfFile = { filename: string; content: Buffer };

export async function buildContractPdf(
  data: ContractPdfData,
  template: DocumentTemplateContent,
  locale: Locale,
  variant: "full" | "email",
  sample = false,
): Promise<PdfFile> {
  registerPdfFonts();
  const content = await renderToBuffer(
    <ContractPdf
      data={data}
      template={template}
      locale={locale}
      variant={variant}
      sample={sample}
    />,
  );
  const t = pdfTranslator(locale, "Pdf");
  return { filename: t("filename.contract", { number: data.contract.number }), content };
}

export async function buildInvoicePdf(
  invoice: InvoiceContent,
  template: DocumentTemplateContent,
  locale: Locale,
  sample = false,
): Promise<PdfFile> {
  registerPdfFonts();
  const content = await renderToBuffer(
    <InvoicePdf content={invoice} template={template} locale={locale} sample={sample} />,
  );
  const t = pdfTranslator(locale, "Pdf");
  return {
    filename: t(invoice.kind === "CREDIT_NOTE" ? "filename.creditNote" : "filename.invoice", {
      number: invoice.number,
    }),
    content,
  };
}

export async function buildTermsPdf(
  terms: {
    title: string;
    version: string;
    date: string;
    sections: { key: string; title: string; paragraphs: string[] }[];
  },
  template: DocumentTemplateContent,
  locale: Locale,
  sample = false,
): Promise<PdfFile> {
  registerPdfFonts();
  const content = await renderToBuffer(
    <TermsPdf {...terms} template={template} locale={locale} sample={sample} />,
  );
  const t = pdfTranslator(locale, "Pdf");
  return { filename: t("filename.terms", { version: terms.version }), content };
}

/** A fictitious document with a template draft (/admin/documents preview). No database. */
export function renderSamplePdf(
  kind: "contract" | "invoice" | "terms",
  template: DocumentTemplateContent,
  locale: Locale,
): Promise<PdfFile> {
  switch (kind) {
    case "contract":
      return buildContractPdf(sampleContract(template, locale), template, locale, "full", true);
    case "invoice":
      return buildInvoicePdf(sampleInvoice(), template, locale, true);
    case "terms":
      return buildTermsPdf(sampleTerms(locale), template, locale, true);
  }
}
