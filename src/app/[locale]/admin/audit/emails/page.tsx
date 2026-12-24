import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { ACTION_LINK } from "@/components/ui";
import { AuditTabs } from "@/components/admin/audit-tabs";
import { ConsolePageHead, PANEL } from "@/components/admin/console-panel";
import { EmailRecipient, EmailStatusBadge, emailTemplateLabel } from "@/components/admin/email-log";
import { FilterForm, SearchField, SelectField } from "@/components/admin/filter-form";
import { Link } from "@/i18n/navigation";
import { formatDateTimeSeconds } from "@/lib/date-format";
import { EMAIL_STATUSES, emailLogPageHref, parseEmailLogFilter } from "@/lib/email-log";
import { requireAdmin } from "@/server/auth";
import { listEmailLog, listEmailLogTemplates } from "@/server/email-log";

export async function generateMetadata() {
  const t = await getTranslations("EmailLog");
  return { title: t("title") };
}

// Emails the site sent, or tried to (D60). AUDIT right: who received what, never the content.
export default async function AdminEmailLogPage({
  searchParams,
}: PageProps<"/[locale]/admin/audit/emails">) {
  const t = await getTranslations("EmailLog");
  return (
    <section className="space-y-5">
      <ConsolePageHead title={t("title")} description={t("intro")} />
      <AuditTabs current="emails" />
      <Suspense fallback={<Loading />}>
        <EmailLogList searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function EmailLogList({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/audit/emails">["searchParams"];
}) {
  await requireAdmin("AUDIT");
  const { filter, values } = parseEmailLogFilter(await searchParams);
  const [t, kinds, format, templates, { rows, nextCursor }] = await Promise.all([
    getTranslations("EmailLog"),
    getTranslations("AdminEmails"),
    getFormatter(),
    listEmailLogTemplates(),
    listEmailLog(filter),
  ]);
  const label = (template: string) => emailTemplateLabel(kinds as never, t as never, template);
  const booking = (b: { id: string; reference: string } | null) =>
    b ? (
      <Link href={`/admin/bookings/${b.id}`} className="text-link underline">
        {b.reference}
      </Link>
    ) : (
      <span className="text-muted">—</span>
    );
  const reason = (error: string | null) =>
    error ? (t.has(`errors.${error}` as never) ? t(`errors.${error}` as never) : error) : null;

  return (
    <div className="space-y-5">
      <FilterForm
        resetHref="/admin/audit/emails"
        filtered={Object.values(values).some(Boolean)}
        search={<SearchField value={values.q} placeholder={t("searchPlaceholder")} />}
      >
        <SelectField
          name="status"
          label={t("columns.status")}
          value={values.status}
          options={EMAIL_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
        />
        <SelectField
          name="template"
          label={t("columns.template")}
          value={values.template}
          options={templates
            .map((x) => ({ value: x, label: label(x) }))
            .sort((a, b) => a.label.localeCompare(b.label))}
        />
      </FilterForm>

      {rows.length === 0 ? (
        <p className={`${PANEL} text-muted p-6 text-center`}>{t("empty")}</p>
      ) : (
        <>
          {/* Phones: one card per email; the table from md. */}
          <ul className="space-y-2 md:hidden">
            {rows.map((r) => (
              <li key={r.id} className={`${PANEL} space-y-1.5 p-3`}>
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-muted tabular-nums">
                    {formatDateTimeSeconds(format, r.createdAt)}
                  </span>
                  <EmailStatusBadge status={r.status} />
                </p>
                <p className="font-semibold">{label(r.template)}</p>
                <p className="text-sm break-all">
                  <EmailRecipient recipient={r.recipient} />
                </p>
                {r.booking && <p className="text-sm">{booking(r.booking)}</p>}
                {r.error && <p className="text-muted text-sm">{reason(r.error)}</p>}
              </li>
            ))}
          </ul>
          <div className={`${PANEL} overflow-hidden px-4 py-2 max-md:hidden`}>
            <DataTable
              headers={[
                t("columns.time"),
                t("columns.template"),
                t("columns.recipient"),
                t("columns.booking"),
                t("columns.status"),
              ]}
              rows={rows.map((r) => [
                <span key="time" className="whitespace-nowrap tabular-nums">
                  {formatDateTimeSeconds(format, r.createdAt)}
                </span>,
                label(r.template),
                <span key="to" className="break-all">
                  <EmailRecipient recipient={r.recipient} />
                </span>,
                booking(r.booking),
                <span key="status" className="space-y-1">
                  <EmailStatusBadge status={r.status} />
                  {r.error && <span className="text-muted block text-sm">{reason(r.error)}</span>}
                </span>,
              ])}
            />
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-6 empty:hidden">
        {filter.cursor && (
          <Link href={emailLogPageHref(values)} className={ACTION_LINK}>
            {t("newest")}
          </Link>
        )}
        {nextCursor && (
          <Link href={emailLogPageHref(values, nextCursor)} className={ACTION_LINK}>
            {t("next")}
          </Link>
        )}
      </div>
    </div>
  );
}
