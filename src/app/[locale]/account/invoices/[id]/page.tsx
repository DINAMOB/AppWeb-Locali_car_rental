import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { InvoiceDocument } from "@/components/invoice-document";
import { Loading } from "@/components/loading";
import { parseInvoiceContent } from "@/lib/invoice";
import { requireUser } from "@/server/auth";
import { getCustomerInvoice } from "@/server/invoices";

export async function generateMetadata() {
  const t = await getTranslations("Invoice");
  return { title: t("kind.INVOICE") };
}

export default function AccountInvoicePage({
  params,
}: PageProps<"/[locale]/account/invoices/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <CustomerInvoice params={params} />
    </Suspense>
  );
}

/** The customer's printable copy of an invoice or credit note of one of their bookings. */
async function CustomerInvoice({
  params,
}: Pick<PageProps<"/[locale]/account/invoices/[id]">, "params">) {
  const { user } = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  // Filtered by the session's user id: someone else's invoice is a 404.
  const invoice = await getCustomerInvoice(user.id, id);
  if (!invoice) notFound();
  return (
    <InvoiceDocument
      content={parseInvoiceContent(invoice.content)}
      backHref={`/account/bookings/${invoice.booking.id}`}
    />
  );
}
