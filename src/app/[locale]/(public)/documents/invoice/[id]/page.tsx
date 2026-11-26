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
import { getPartnerInvoice } from "@/server/invoices";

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
 * The after-sales partner's invoice, opened from its email (D34): to print or save as PDF. A
 * wrong token, or an invoice that is not a partner's, is a 404.
 */
async function PartnerInvoice({
  params,
  searchParams,
}: PageProps<"/[locale]/documents/invoice/[id]">) {
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const token = typeof query.t === "string" ? query.t : undefined;
  if (!z.uuid().safeParse(id).success) notFound();
  if (!isValidDocumentToken("partner-invoice", id, token, env.BETTER_AUTH_SECRET)) notFound();
  const invoice = await getPartnerInvoice(id);
  if (!invoice) notFound();
  return <InvoiceDocument content={parseInvoiceContent(invoice.content)} />;
}
