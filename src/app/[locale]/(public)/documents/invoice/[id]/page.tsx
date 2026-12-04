import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { InvoiceDocument } from "@/components/invoice-document";
import { Loading } from "@/components/loading";
import { isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { parseInvoiceContent } from "@/lib/invoice";
import { getInvoiceContent, getPartnerInvoice } from "@/server/invoices";
import { getContract } from "@/server/contracts";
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
    <div className="wrap py-10">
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
  // The partner gets the courtesy car's signed contract with its invoice (owner request, D40).
  const contract = invoice.bookingId ? await getContract(invoice.bookingId) : null;
  return (
    <div className="space-y-12">
      <InvoiceDocument content={parseInvoiceContent(invoice.content)} />
      {contract && (
        <div className="border-t pt-12 print:break-before-page print:border-0 print:pt-0">
          <ContractDocument file={contract} />
        </div>
      )}
    </div>
  );
}
