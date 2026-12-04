import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { InvoiceDocument } from "@/components/invoice-document";
import { Loading } from "@/components/loading";
import { parseInvoiceContent } from "@/lib/invoice";
import { logAuditAfterResponse } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { getInvoice } from "@/server/invoices";
import { PANEL } from "@/components/admin/console-panel";

export async function generateMetadata() {
  const t = await getTranslations("Invoice");
  return { title: t("kind.INVOICE") };
}

export default function AdminInvoicePage({ params }: PageProps<"/[locale]/admin/invoices/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <StaffInvoice params={params} />
    </Suspense>
  );
}

async function StaffInvoice({
  params,
}: Pick<PageProps<"/[locale]/admin/invoices/[id]">, "params">) {
  const { user } = await requireAdmin("PAYMENTS");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  const invoice = await getInvoice(id);
  if (!invoice) notFound();
  logAuditAfterResponse(user, {
    action: "invoice.view",
    targetType: "invoice",
    targetId: id,
    details: { booking: invoice.booking.id },
  });
  return (
    // The document on a white sheet over the console ground; printed without the sheet.
    <div
      className={`${PANEL} max-w-3xl p-4 sm:p-8 print:max-w-none print:border-0 print:p-0 print:shadow-none`}
    >
      <InvoiceDocument
        content={parseInvoiceContent(invoice.content)}
        backHref={`/admin/bookings/${invoice.booking.id}`}
      />
    </div>
  );
}
