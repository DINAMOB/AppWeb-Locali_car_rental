import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import {
  DayRangeFields,
  FilterForm,
  ResultCount,
  SearchField,
  SelectField,
} from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { BUTTON_SECONDARY, FIELD_PICKER, SECTION_TITLE } from "@/components/ui";
import { ConsolePageHead, PANEL, PANEL_BODY } from "@/components/admin/console-panel";
import { Field } from "@/components/field";
import { Link } from "@/i18n/navigation";
import {
  dayValues,
  INVOICE_KINDS,
  isFiltered,
  parseInvoiceFilter,
  type Query,
} from "@/lib/admin-filters";
import { parseInvoiceContent } from "@/lib/invoice";
import { formatCents } from "@/lib/money";
import { requireAdmin } from "@/server/auth";
import { listInvoices } from "@/server/invoices";
import { DateField } from "@/components/date-field";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("payments") };
}

// Invoices and credit notes (issued on confirmation / cancellation, src/server/invoices.ts).
// Stripe payments will be listed here too once online checkout exists.
export default async function AdminPaymentsPage({
  searchParams,
}: PageProps<"/[locale]/admin/payments">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-5">
      <ConsolePageHead title={t("payments")} />
      <Suspense fallback={<Loading />}>
        <Invoices searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const SHOWN = 200;

async function Invoices({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/payments">["searchParams"];
}) {
  await requireAdmin("PAYMENTS");
  const query: Query = await searchParams;
  const filter = parseInvoiceFilter(query);
  const [t, ta, format, locale, invoices] = await Promise.all([
    getTranslations("Invoice"),
    getTranslations("Admin"),
    getFormatter(),
    getLocale(),
    listInvoices(filter, SHOWN),
  ]);
  return (
    <>
      {/* Plain GET form: the browser downloads the CSV from the Route Handler. */}
      <form
        method="get"
        action="/api/admin/invoices"
        className={`${PANEL_BODY} flex flex-wrap items-end gap-4`}
      >
        <h2 className={`${SECTION_TITLE} w-full`}>{t("export.title")}</h2>
        <input type="hidden" name="locale" value={locale} />
        <Field label={t("export.from")}>
          <DateField name="from" className={FIELD_PICKER} />
        </Field>
        <Field label={t("export.to")}>
          <DateField name="to" after="from" className={FIELD_PICKER} />
        </Field>
        <button type="submit" className={BUTTON_SECONDARY}>
          {t("export.submit")}
        </button>
      </form>

      <FilterForm
        resetHref="/admin/payments"
        filtered={isFiltered(filter)}
        search={<SearchField value={filter.q} placeholder={ta("filters.placeholders.invoices")} />}
      >
        <SelectField
          name="kind"
          label={t("list.columns.kind")}
          value={filter.kind}
          options={INVOICE_KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) }))}
        />
        <DayRangeFields {...dayValues(query)} />
      </FilterForm>
      <ResultCount count={invoices.length} capped={SHOWN} />
      {invoices.length === 0 ? (
        <p className={`${PANEL} text-muted p-6 text-center`}>
          {isFiltered(filter) ? ta("filters.empty") : t("list.empty")}
        </p>
      ) : (
        <div className={`${PANEL} overflow-hidden px-4 py-2`}>
          <DataTable
            headers={[
              t("list.columns.number"),
              t("list.columns.kind"),
              t("list.columns.date"),
              t("list.columns.booking"),
              { label: t("list.columns.customer"), hideBelow: "sm" },
              { label: t("list.columns.total"), numeric: true },
            ]}
            rows={invoices.map((i) => [
              <Link
                key="n"
                href={`/admin/invoices/${i.id}`}
                className="text-link font-mono underline"
              >
                {i.number}
              </Link>,
              t(`kind.${i.kind}`),
              format.dateTime(i.issuedAt, { dateStyle: "medium" }),
              <Link
                key="b"
                href={`/admin/bookings/${i.booking.id}`}
                className="text-link font-mono underline"
              >
                {i.booking.reference}
              </Link>,
              // Frozen at issue: the name printed on the invoice.
              parseInvoiceContent(i.content).buyer.name,
              <span key="t" className="tabular-nums">
                {formatCents(format, i.totalCents)}
              </span>,
            ])}
          />
        </div>
      )}
    </>
  );
}
