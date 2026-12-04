import { getTranslations } from "next-intl/server";
import { LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { listBookingInvoices } from "@/server/invoices";

/**
 * Links to the invoice and credit note of a booking, if any. The caller has already checked
 * access to the booking; for a customer, pass their id (requireUser()) as `customerId`, which
 * also filters here.
 */
export async function InvoiceLinks({
  bookingId,
  customerId,
}: {
  bookingId: string;
  customerId?: string;
}) {
  const [t, invoices] = await Promise.all([
    getTranslations("Invoice"),
    listBookingInvoices(bookingId, customerId),
  ]);
  if (invoices.length === 0) return null;
  const base = customerId === undefined ? "/admin/invoices" : "/account/invoices";
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <span className={`${LABEL} text-muted`}>{t("documents")}</span>
      {invoices.map((i) => (
        <Link
          key={i.id}
          href={`${base}/${i.id}`}
          className="border-field hover:border-foreground inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-medium transition-colors"
        >
          {t(`kind.${i.kind}`)} {i.number}
        </Link>
      ))}
    </p>
  );
}
