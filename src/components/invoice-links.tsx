import { getTranslations } from "next-intl/server";
import { ACTION_LINK, LABEL } from "@/components/ui";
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
  // A plain list of links, like the site's other links: pills wrapped badly on a phone.
  return (
    <div className="text-sm">
      <p className={`${LABEL} text-muted mb-2`}>{t("documents")}</p>
      <ul className="flex flex-col items-start gap-x-6 gap-y-3 sm:flex-row sm:flex-wrap">
        {invoices.map((i) => (
          <li key={i.id}>
            <Link href={`${base}/${i.id}`} className={`${ACTION_LINK} tabular-nums`}>
              {t(`kind.${i.kind}`)} {i.number}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
