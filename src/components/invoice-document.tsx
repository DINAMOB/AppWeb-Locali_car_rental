import { getFormatter, getTranslations } from "next-intl/server";
import { Fragment, type ReactNode } from "react";
import { PrintButton } from "@/components/print-button";
import { ScrollX } from "@/components/scroll-x";
import { ACTION_LINK, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { hasRealEmail } from "@/lib/client-email";
import type { InvoiceContent } from "@/lib/invoice";
import { formatCents } from "@/lib/money";

const DATE = { dateStyle: "long" } as const satisfies Intl.DateTimeFormatOptions;

/**
 * Printable invoice or credit note, rendered only from the content frozen at issue
 * (Invoice.content), never from the current booking or vehicle. Shared by the customer and
 * the staff pages, which check access before rendering it. "Print → Save as PDF" gives the
 * PDF: `print:` classes drop the on-screen chrome.
 */
export async function InvoiceDocument({
  content,
  backHref,
}: {
  content: InvoiceContent;
  /** None on a page opened from an email link (the after-sales partner has no account). */
  backHref?: string;
}) {
  const [t, format] = await Promise.all([getTranslations("Invoice"), getFormatter()]);
  const money = (cents: number) => formatCents(format, cents);
  const date = (iso: string) => format.dateTime(new Date(iso), DATE);
  const rate = format.number(content.vatRateBp / 10_000, {
    style: "percent",
    maximumFractionDigits: 2,
  });
  const { seller, buyer, vehicle, booking } = content;
  const credit = content.kind === "CREDIT_NOTE";

  return (
    <article className="max-w-3xl space-y-8 print:max-w-none print:text-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        {backHref ? (
          <Link href={backHref} className={ACTION_LINK}>
            <span aria-hidden="true">←</span>
            {t("backToBooking")}
          </Link>
        ) : (
          <span />
        )}
        <PrintButton label={t("print")} />
      </div>

      <header className="flex flex-wrap items-start justify-between gap-6">
        <div className="space-y-1">
          <h1 className={PAGE_TITLE}>{t(`kind.${content.kind}`)}</h1>
          <p className="font-mono">{t("number", { number: content.number })}</p>
          <p>{t("issuedOn", { date: date(content.issuedAt) })}</p>
          {content.dueAt && (
            <p>
              {t("fieldLabel", { label: t("meta.due") })} {date(content.dueAt)}
            </p>
          )}
          <p className="text-muted font-mono text-sm">
            {t("booking", { reference: booking.reference })}
          </p>
        </div>
        {content.credits && (
          <p role="note" className="border-accent max-w-xs border-l-4 py-2 pl-4 text-sm">
            {t("credits", { number: content.credits.number, date: date(content.credits.issuedAt) })}
          </p>
        )}
      </header>

      <div className="grid gap-8 sm:grid-cols-2 print:grid-cols-2">
        <Party title={t("seller")}>
          <Field
            label={t("fieldLabel", { label: t("companyName") })}
            value={seller.name}
            empty={t("toComplete")}
          />
          <Field
            label={t("fieldLabel", { label: t("sellerFields.legalForm") })}
            value={seller.legalForm}
            empty={t("toComplete")}
          />
          <Field
            label={t("fieldLabel", { label: t("address") })}
            value={seller.address}
            empty={t("toComplete")}
          />
          <Field
            label={t("fieldLabel", { label: t("sellerFields.registration") })}
            value={seller.registration}
            empty={t("toComplete")}
          />
          <Field
            label={t("fieldLabel", { label: t("sellerFields.vatNumber") })}
            value={seller.vatNumber}
            empty={t("toComplete")}
          />
          <Field
            label={t("fieldLabel", { label: t("sellerFields.email") })}
            value={seller.email}
            empty={t("toComplete")}
          />
          <Field
            label={t("fieldLabel", { label: t("sellerFields.phone") })}
            value={seller.phone}
            empty={t("toComplete")}
          />
        </Party>
        <Party title={t("buyer")}>
          <p className="font-semibold">{buyer.name}</p>
          {buyer.address && <p className="whitespace-pre-line">{buyer.address}</p>}
          {buyer.vatNumber && <p>{t("buyerVat", { number: buyer.vatNumber })}</p>}
          {/* A customer without email (D28): never the placeholder address. */}
          {hasRealEmail(buyer.email) && <p>{buyer.email}</p>}
          {content.order && (
            <>
              <p className="font-medium">{t("orderNumber", { number: content.order.number })}</p>
              <p>{t("orderDriver", { name: content.order.driver })}</p>
              {content.order.plate && <p>{t("orderPlate", { plate: content.order.plate })}</p>}
              {content.order.repairOrder && (
                <p>{t("orderRepair", { number: content.order.repairOrder })}</p>
              )}
            </>
          )}
        </Party>
      </div>

      {/* Scrolls on a narrow screen; printed in full (a clipped amount would be lost on paper). */}
      <ScrollX className="print:overflow-visible">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th scope="col" className="py-2 pr-2 font-semibold">
                {t("columns.description")}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t("columns.quantity")}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t("columns.unitNet")}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t("columns.unitPrice")}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t("columns.vatRate")}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t("columns.net")}
              </th>
              <th scope="col" className="py-2 pl-2 text-right font-semibold">
                {t("columns.total")}
              </th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {content.lines.map((line, i) => (
              <tr key={i} className="border-b align-top">
                <td className="py-2 pr-2">
                  {line.kind === "DISCOUNT"
                    ? t("discountLine", { percent: line.percent ?? 0 })
                    : line.kind === "DELIVERY"
                      ? line.km == null
                        ? t("deliveryLine")
                        : t("deliveryLineKm", { km: line.km })
                      : line.kind === "OPTION"
                        ? t("optionLine", { name: line.name ?? "" })
                        : line.kind === "LATE_RETURN"
                          ? t("lateReturnLine", { units: line.units ?? 0 })
                          : line.kind === "FUEL"
                            ? t("fuelLine", { units: line.units ?? 0 })
                            : t("line", {
                                vehicle: `${vehicle.brand} ${vehicle.model}`,
                                plate: vehicle.plate,
                                start: formatDateTime(format, new Date(booking.startAt)),
                                end: formatDateTime(format, new Date(booking.endAt)),
                              })}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  {line.flat
                    ? t("flat")
                    : line.kind === "RENTAL" || line.kind === "OPTION"
                      ? t("days", { count: line.quantity })
                      : null}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  {money(line.unitNetCents)}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  {money(line.unitPriceCents)}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">{rate}</td>
                <td className="px-2 py-2 text-right whitespace-nowrap">{money(line.netCents)}</td>
                <td className="py-2 pl-2 text-right whitespace-nowrap">{money(line.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollX>

      <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 tabular-nums">
        <dt>{t("totals.net")}</dt>
        <dd className="text-right">{money(content.netCents)}</dd>
        <dt>{t("totals.vat", { rate })}</dt>
        <dd className="text-right">{money(content.vatCents)}</dd>
        <dt className="border-t pt-1 font-semibold">
          {t(credit ? "totals.totalCredit" : "totals.total")}
        </dt>
        <dd className="border-t pt-1 text-right font-semibold">{money(content.totalCents)}</dd>
      </dl>

      <footer className="text-muted space-y-1 border-t pt-4 text-sm">
        {content.payment && (
          <p className="text-foreground">
            {content.payment.method === "ONLINE"
              ? t("paidOnline", { date: date(content.payment.paidAt) })
              : content.payment.instrument
                ? t("paidAtCounterWith", {
                    date: date(content.payment.paidAt),
                    method: t(`paymentMethod.${content.payment.instrument}`),
                  })
                : t("paidAtCounter", { date: date(content.payment.paidAt) })}
          </p>
        )}
        {content.order && !credit && !content.dueAt && (
          <p className="text-foreground">{t("payOnInvoice")}</p>
        )}
        {/* Corrected after a change of dates or price, the balance not taken yet (D36). */}
        {!content.payment && !content.order && !credit && (
          <p className="text-foreground">{t("balanceDue")}</p>
        )}
        <p>{t("mentions.service")}</p>
        <p>{t("mentions.vat", { rate })}</p>
        {/* Between professionals (the after-sales partner): mandatory terms, art. L441-10. */}
        {content.order && !credit && (
          <>
            <p>{t("terms.noEarlyDiscount")}</p>
            <p>{t("terms.latePenalty")}</p>
            <p>{t("terms.recoveryFee")}</p>
          </>
        )}
        {content.bank && !credit && (
          <dl className="bg-surface rounded-card mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 p-4">
            <dt className="text-foreground col-span-2 mb-1 font-semibold">{t("bank.title")}</dt>
            {(["beneficiary", "bic", "iban", "intermediaryBic", "reference"] as const).map(
              (k) =>
                (content.bank![k] || k === "iban" || k === "bic" || k === "beneficiary") && (
                  <Fragment key={k}>
                    <dt>{t(`bank.${k}`)}</dt>
                    <dd className={content.bank![k] ? "text-foreground" : "text-danger"}>
                      {content.bank![k] ?? t("toComplete")}
                    </dd>
                  </Fragment>
                ),
            )}
          </dl>
        )}
      </footer>
    </article>
  );
}

function Party({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1 text-sm">
      <h2 className={`${SECTION_TITLE} mb-3`}>{title}</h2>
      {children}
    </section>
  );
}

/** `label` comes with its colon (Invoice.fieldLabel: French spacing in French only). A missing seller detail stays visible in red so it gets filled in before launch (like /legal). */
function Field({ label, value, empty }: { label: string; value: string | null; empty: string }) {
  return (
    <p>
      <span className="text-muted">{label}</span>{" "}
      <span className={value ? undefined : "text-danger"}>{value ?? empty}</span>
    </p>
  );
}
