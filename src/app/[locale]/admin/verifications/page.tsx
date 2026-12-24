import { connection } from "next/server";
import { AlertPill } from "@/components/admin/alert-pill";
import { Link } from "@/i18n/navigation";
import { agencyDay, fullYears } from "@/lib/driver";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { getFormatter, getTranslations } from "next-intl/server";
import { ACTION_LINK, INFO_TERM, INFO_VALUE } from "@/components/ui";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/admin/action-button";
import { ReasonForm } from "@/components/admin/reason-form";
import { QuickSearch } from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { pickTab, TabLinks } from "@/components/tab-links";
import { LICENSE_REJECT_REASONS } from "@/lib/admin-action";
import { searchText } from "@/lib/admin-filters";
import { formatDateTime } from "@/lib/date-format";
import { logAuditAfterResponse } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { listPendingLicenseVerifications, listRecentLicenseVerifications } from "@/server/users";
import { rejectLicenseAction, verifyLicenseAction } from "./actions";
import { ClientEmail } from "@/components/admin/client-email";
import { ConsolePageHead, PANEL } from "@/components/admin/console-panel";

const isId = (v: string) => z.uuid().safeParse(v).success;

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("verifications") };
}

export default async function AdminVerificationsPage({
  searchParams,
}: PageProps<"/[locale]/admin/verifications">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-5">
      <ConsolePageHead title={t("verifications")} description={t("licenseCheck.intro")} />
      <Suspense fallback={<Loading />}>
        <Tabs searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const TABS = ["pending", "recent"] as const;

/** To check and already checked in two tabs: the decision buttons stay alone on their screen. */
async function Tabs({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/verifications">["searchParams"];
}) {
  await requireAdmin("CUSTOMERS");
  const [t, query] = await Promise.all([getTranslations("Admin"), searchParams]);
  const tab = pickTab(query.tab, TABS);
  return (
    <div className="space-y-5">
      <TabLinks
        look="pills"
        label={t("verifications")}
        current={tab}
        tabs={[
          { key: "pending", label: t("licenseCheck.tabPending"), href: "/admin/verifications" },
          {
            key: "recent",
            label: t("licenseCheck.recent"),
            href: "/admin/verifications?tab=recent",
          },
        ]}
      />
      {tab === "pending" ? (
        <PendingList searchParams={searchParams} />
      ) : (
        <RecentList searchParams={searchParams} />
      )}
    </div>
  );
}

async function PendingList({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/verifications">["searchParams"];
}) {
  const { user } = await requireAdmin("CUSTOMERS");
  const query = await searchParams;
  const q = searchText(query);
  // One customer only: the licence step of a booking, or the customer's file, links here.
  const onlyId = typeof query.user === "string" && isId(query.user) ? query.user : undefined;
  const [t, tr, td, format, pending] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Reasons"),
    getTranslations("Driver.admin"),
    getFormatter(),
    listPendingLicenseVerifications(q, onlyId),
  ]);
  const showAll = onlyId && (
    <Link href="/admin/verifications" className={ACTION_LINK}>
      {t("licenseCheck.showAll")}
    </Link>
  );
  // Calendar days (@db.Date, midnight UTC): formatted in UTC so the day does not shift.
  const day = (date: Date | null) =>
    date ? format.dateTime(date, { dateStyle: "medium", timeZone: "UTC" }) : "—";
  const search = (
    <QuickSearch
      value={q}
      placeholder={t("filters.placeholders.verifications")}
      resetHref="/admin/verifications"
    />
  );
  if (pending.length === 0) {
    return (
      <div className="space-y-4">
        {!onlyId && search}
        {onlyId ? (
          <div className={`${PANEL} space-y-2 p-4 sm:p-5`}>
            <p role="status">{t("licenseCheck.notPending")}</p>
            <div className="flex flex-wrap gap-4">
              <Link href={`/admin/users/${onlyId}`} className={ACTION_LINK}>
                {t("licenseCheck.openCustomer")}
              </Link>
              {showAll}
            </div>
          </div>
        ) : (
          <p className={`${PANEL} text-muted p-6 text-center`}>
            {t(q ? "filters.empty" : "noPendingVerifications")}
          </p>
        )}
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
  await connection(); // today's date for the age and licence checks below
  const today = agencyDay(new Date());
  const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  // Who leaves soonest first: their licence is the one to check now.
  const sorted = [...pending].sort(
    (a, b) =>
      (a.bookings[0]?.startAt.getTime() ?? Infinity) -
      (b.bookings[0]?.startAt.getTime() ?? Infinity),
  );
  return (
    <div className="space-y-4">
      {onlyId ? (
        <p
          role="status"
          className={`${PANEL} flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3`}
        >
          <span>{t("licenseCheck.onlyOne", { name: pending[0].name })}</span>
          {showAll}
        </p>
      ) : (
        search
      )}
      <ul className="space-y-4">
        {sorted.map((u) => {
          const next = u.bookings[0];
          const age = u.birthDate ? fullYears(iso(u.birthDate)!, today) : null;
          const seniority = u.licenseIssuedOn ? fullYears(iso(u.licenseIssuedOn)!, today) : null;
          const expired = !!u.licenseExpiresOn && iso(u.licenseExpiresOn)! < today;
          // What the site can tell from the typed data; the original document says the rest.
          const checks = [
            {
              ok: age !== null && age >= RENTAL_POLICY.minDriverAge,
              text:
                age === null
                  ? t("licenseCheck.ageUnknown")
                  : t("licenseCheck.age", { age, min: RENTAL_POLICY.minDriverAge }),
            },
            {
              ok: seniority !== null && seniority >= RENTAL_POLICY.minLicenseYears,
              text:
                seniority === null
                  ? t("licenseCheck.seniorityUnknown")
                  : t("licenseCheck.seniority", {
                      years: seniority,
                      min: RENTAL_POLICY.minLicenseYears,
                    }),
            },
            {
              ok: !expired,
              text: u.licenseExpiresOn
                ? t(expired ? "licenseCheck.expired" : "licenseCheck.validUntil", {
                    date: day(u.licenseExpiresOn),
                  })
                : td("noExpiry"),
            },
          ];
          return (
            <li key={u.id} className={`${PANEL} space-y-4 p-4 sm:p-5`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/admin/users/${u.id}`}
                    className="text-lg font-semibold underline-offset-2 hover:underline"
                  >
                    {u.name}
                  </Link>
                  <p className="text-muted text-sm break-all">
                    <ClientEmail email={u.email} />
                  </p>
                </div>
                {next ? (
                  <Link href={`/admin/bookings/${next.id}`} className="shrink-0">
                    <AlertPill tone="danger">
                      {t("licenseCheck.nextPickup", {
                        date: formatDateTime(format, next.startAt),
                      })}
                    </AlertPill>
                  </Link>
                ) : (
                  <AlertPill tone="ok">{t("licenseCheck.noBooking")}</AlertPill>
                )}
              </div>

              <div className="bg-surface rounded-card grid gap-4 p-4 sm:grid-cols-2">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <div className="col-span-2">
                    <dt className={INFO_TERM}>{t("columns.licenseNumber")}</dt>
                    <dd className={`${INFO_VALUE} font-mono text-base`} translate="no">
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
                </dl>
                <ul className="space-y-1.5 text-sm" aria-label={t("licenseCheck.autoChecks")}>
                  {checks.map((c) => (
                    <li key={c.text} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${c.ok ? "bg-success text-success-foreground" : "border-danger text-danger bg-danger/10 border"}`}
                      >
                        {c.ok ? "✓" : "!"}
                      </span>
                      <span className={c.ok ? "" : "text-danger font-medium"}>{c.text}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-start gap-3 border-t pt-4">
                <ActionButton
                  variant="primary"
                  label={t("licenseCheck.verify")}
                  confirm={t("licenseCheck.verifyConfirm", { name: u.name })}
                  action={verifyLicenseAction.bind(null, u.id, u.updatedAt)}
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
          );
        })}
      </ul>
    </div>
  );
}

async function RecentList({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/verifications">["searchParams"];
}) {
  await requireAdmin("CUSTOMERS");
  const q = searchText(await searchParams);
  const [t, format, recent] = await Promise.all([
    getTranslations("Admin"),
    getFormatter(),
    listRecentLicenseVerifications(q),
  ]);
  const search = (
    <QuickSearch
      value={q}
      placeholder={t("filters.placeholders.verifications")}
      resetHref="/admin/verifications?tab=recent"
      hidden={{ tab: "recent" }}
    />
  );
  if (recent.length === 0) {
    return (
      <div className="space-y-4">
        {search}
        <p className={`${PANEL} text-muted p-6 text-center`}>
          {t(q ? "filters.empty" : "licenseCheck.recentEmpty")}
        </p>
      </div>
    );
  }
  return (
    <section className="space-y-4">
      {search}
      <h2 className="sr-only">{t("licenseCheck.recent")}</h2>
      <div className={`${PANEL} overflow-hidden px-4 py-2`}>
        <DataTable
          headers={[t("columns.name"), t("columns.verifiedAt"), t("columns.verifiedBy")]}
          rows={recent.map((u) => [
            u.name,
            formatDateTime(format, u.licenseVerifiedAt!),
            u.licenseVerifiedByName ?? "—",
          ])}
        />
      </div>
    </section>
  );
}
