import { getFormatter, getTranslations } from "next-intl/server";
import { INFO_TERM, INFO_VALUE, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { ReasonForm } from "@/components/admin/reason-form";
import { FilterForm, SearchField } from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { LICENSE_REJECT_REASONS } from "@/lib/admin-action";
import { searchText } from "@/lib/admin-filters";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { logAuditAfterResponse } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { listPendingLicenseVerifications, listRecentLicenseVerifications } from "@/server/users";
import { rejectLicenseAction, verifyLicenseAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("verifications") };
}

export default async function AdminVerificationsPage({
  searchParams,
}: PageProps<"/[locale]/admin/verifications">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <h1 className={PAGE_TITLE}>{t("verifications")}</h1>
      <p className="text-muted max-w-prose text-sm">{t("licenseCheck.intro")}</p>
      <Suspense fallback={<Loading />}>
        <PendingList searchParams={searchParams} />
        <RecentList />
      </Suspense>
    </section>
  );
}

async function PendingList({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/verifications">["searchParams"];
}) {
  const { user } = await requireAdmin("CUSTOMERS");
  const q = searchText(await searchParams);
  const [t, tr, td, format, pending] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Reasons"),
    getTranslations("Driver.admin"),
    getFormatter(),
    listPendingLicenseVerifications(q),
  ]);
  // Calendar days (@db.Date, midnight UTC): formatted in UTC so the day does not shift.
  const day = (date: Date | null) =>
    date ? format.dateTime(date, { dateStyle: "medium", timeZone: "UTC" }) : "—";
  const search = (
    <FilterForm resetHref="/admin/verifications" filtered={Boolean(q)}>
      <SearchField value={q} placeholder={t("filters.placeholders.verifications")} />
    </FilterForm>
  );
  if (pending.length === 0) {
    return (
      <div className="space-y-4">
        {q && search}
        <p>{t(q ? "filters.empty" : "noPendingVerifications")}</p>
      </div>
    );
  }
  // Consultation of licence data: one line per page view, the count only (never the numbers).
  logAuditAfterResponse(user, {
    action: "license.view",
    targetType: "licenses",
    details: { count: pending.length },
  });
  // Licence scans (upload, signed URLs) come later: for now staff check the original document.
  return (
    <div className="space-y-4">
      {search}
      {/* One card per person: the refusal form opens full width under the details (a table
          cell squeezed it on a phone). */}
      <ul className="border-t">
        {pending.map((u) => (
          <li key={u.id} className="space-y-3 border-b py-4">
            <div>
              <p className="font-semibold">{u.name}</p>
              <p className="text-muted text-sm break-all">{u.email}</p>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <dt className={INFO_TERM}>{t("columns.licenseNumber")}</dt>
                <dd className={`${INFO_VALUE} font-mono`} translate="no">
                  {u.licenseNumber}
                </dd>
              </div>
              <div>
                <dt className={INFO_TERM}>{td("birthDate")}</dt>
                <dd className={INFO_VALUE}>{day(u.birthDate)}</dd>
              </div>
              <div>
                <dt className={INFO_TERM}>{td("issuedOn")}</dt>
                <dd className={INFO_VALUE}>{day(u.licenseIssuedOn)}</dd>
              </div>
              <div>
                <dt className={INFO_TERM}>{td("expiresOn")}</dt>
                <dd className={INFO_VALUE}>
                  {u.licenseExpiresOn ? day(u.licenseExpiresOn) : td("noExpiry")}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-start gap-3">
              <ActionButton
                label={t("licenseCheck.verify")}
                confirm={t("licenseCheck.verifyConfirm", { name: u.name })}
                action={verifyLicenseAction.bind(null, u.id)}
              />
              <ReasonForm
                label={t("licenseCheck.reject")}
                submit={t("licenseCheck.rejectSubmit")}
                reasons={LICENSE_REJECT_REASONS.map((r) => ({
                  value: r,
                  label: tr(`license.${r}`),
                }))}
                action={rejectLicenseAction.bind(null, u.id)}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

async function RecentList() {
  await requireAdmin("CUSTOMERS");
  const [t, format, recent] = await Promise.all([
    getTranslations("Admin"),
    getFormatter(),
    listRecentLicenseVerifications(),
  ]);
  if (recent.length === 0) return null;
  return (
    <section className="space-y-4 pt-8">
      <h2 className={SECTION_TITLE}>{t("licenseCheck.recent")}</h2>
      <DataTable
        headers={[t("columns.name"), t("columns.verifiedAt"), t("columns.verifiedBy")]}
        rows={recent.map((u) => [
          u.name,
          format.dateTime(u.licenseVerifiedAt!, DATE_TIME_FORMAT),
          u.licenseVerifiedByName ?? "—",
        ])}
      />
    </section>
  );
}
