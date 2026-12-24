import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { InvoiceDocument } from "@/components/invoice-document";
import { Loading } from "@/components/loading";
import { ACTION_LINK } from "@/components/ui";
import { documentToken, isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { parseInvoiceContent } from "@/lib/invoice";
import { maskContractForEmail } from "@/lib/pdf-mask";
import { getInvoiceContent, getPartnerInvoice } from "@/server/invoices";
import { getContract } from "@/server/contracts";
import { listScans } from "@/server/scans";
import { ContractDocument } from "@/components/contract-document";

export async function generateMetadata() {
  const t = await getTranslations("Invoice");
  // Opened from a personal link: kept out of search engines.
  return { title: t("kind.INVOICE"), robots: { index: false, follow: false } };
}

export default function PartnerInvoicePage({
  params,
  searchParams,
}: PageProps<"/[locale]/documents/invoice/[id]">) {
  return (
    // <main> already gives the page column (wrap): no second gutter here.
    <div className="py-2 md:py-4">
      <Suspense fallback={<Loading />}>
        <PartnerInvoice params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/**
 * An invoice opened from its email, without an account: the after-sales partner's (D34), or a
 * customer's once paid at the counter. To print or save as PDF. A wrong token is a 404.
 */
async function PartnerInvoice({
  params,
  searchParams,
}: PageProps<"/[locale]/documents/invoice/[id]">) {
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const token = typeof query.t === "string" ? query.t : undefined;
  if (!z.uuid().safeParse(id).success) notFound();
  const partner = isValidDocumentToken("partner-invoice", id, token, env.BETTER_AUTH_SECRET);
  const customer = isValidDocumentToken("customer-invoice", id, token, env.BETTER_AUTH_SECRET);
  if (!partner && !customer) notFound();
  if (customer && !partner) {
    const invoice = await getInvoiceContent(id);
    if (!invoice) notFound();
    return <InvoiceDocument content={parseInvoiceContent(invoice.content)} />;
  }
  const invoice = await getPartnerInvoice(id);
  if (!invoice) notFound();
  // The partner gets, together, the invoice, the courtesy car's signed contract and its own
  // order form as scanned at the booking (owner request, D40; meeting of 2026-12-04).
  const [file, orders, t, tp] = await Promise.all([
    invoice.bookingId ? getContract(invoice.bookingId) : null,
    invoice.bookingId ? listScans({ bookingId: invoice.bookingId }, ["SERVICE_ORDER"]) : [],
    getTranslations("Invoice"),
    getTranslations("Pdf"),
  ]);
  // As in the attached PDF (D61): no licence, identity number nor birth date for the partner.
  const masked =
    file?.contract?.content &&
    maskContractForEmail(file.contract.content, file.contract.amendments, tp("withheld"));
  const contract =
    file?.contract && masked
      ? {
          ...file,
          contract: {
            ...file.contract,
            amendments: masked.amendments,
            // The page formats this field as a date: left out rather than replaced by a text.
            content: {
              ...masked.content,
              driver: { ...masked.content.driver, birthDate: null },
            },
          },
        }
      : file;
  return (
    <div className="space-y-12">
      <InvoiceDocument content={parseInvoiceContent(invoice.content)} />
      {orders.length > 0 && (
        <ul className="bg-surface rounded-card space-y-1 p-4 print:hidden">
          {orders.map((scan) => (
            <li key={scan.id}>
              <a
                className={ACTION_LINK}
                href={`/api/scans/${scan.id}?t=${documentToken("partner-order", scan.id, env.BETTER_AUTH_SECRET)}`}
                target="_blank"
                rel="noopener"
              >
                {t("partnerOrderScan")}
              </a>
            </li>
          ))}
        </ul>
      )}
      {contract && (
        <div className="border-t pt-12 print:break-before-page print:border-0 print:pt-0">
          <ContractDocument file={contract} />
        </div>
      )}
    </div>
  );
}
