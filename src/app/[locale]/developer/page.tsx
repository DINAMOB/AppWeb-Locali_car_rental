import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { MaintenanceSwitch } from "@/components/developer/maintenance-switch";
import { TestDataPurge } from "@/components/developer/test-data-purge";
import { InfoList } from "@/components/info-list";
import { Loading } from "@/components/loading";
import { BUTTON_SECONDARY, FIELD_CONTROL, SUBSECTION_TITLE } from "@/components/ui";
import { ConsolePageHead, PANEL } from "@/components/admin/console-panel";
import { Field } from "@/components/field";
import { formatDateTime } from "@/lib/date-format";
import { PROBLEM_STATUSES, type ProblemStatus } from "@/lib/problem-report";
import { requireDeveloper } from "@/server/auth";
import { listAllProblemReports } from "@/server/problem-reports";
import { LeftBehindFlag } from "@/components/left-behind-flag";
import { setProblemStatusAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Support");
  return { title: t("developer"), robots: { index: false } };
}

/** Status colours (D42): new needs a look (red), in progress (blue), fixed (green). */
const STATUS_CLASS: Record<ProblemStatus, string> = {
  NEW: "border-danger text-danger bg-danger/10",
  IN_PROGRESS: "border-info text-info bg-info/10",
  FIXED: "border-success text-success bg-success/10",
};

// Developer space: maintenance switch, test data purge (D48) and the team's problem reports.
export default async function DevPage({ searchParams }: PageProps<"/[locale]/developer">) {
  const t = await getTranslations("Support");
  return (
    // data-console: no public footer or tab bar here (globals.css), this account cannot book.
    <section data-console className="max-w-4xl space-y-5">
      <LeftBehindFlag name="console" />
      <ConsolePageHead title={t("developer")} description={t("developerScope")} />
      <Suspense fallback={<Loading />}>
        <DeveloperOnly searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function DeveloperOnly({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/developer">["searchParams"];
}) {
  await requireDeveloper();
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  return (
    <>
      <MaintenanceSwitch />
      <TestDataPurge q={(one(params.q) ?? "").slice(0, 100)} outcome={one(params.testData)} />
      <Reports />
    </>
  );
}

async function Reports() {
  const [t, format, all] = await Promise.all([
    getTranslations("Support"),
    getFormatter(),
    listAllProblemReports(),
  ]);
  const when = (d: Date) => formatDateTime(format, d);
  return (
    <div className="space-y-4">
      {all.length > 0 && (
        <p className="font-medium tabular-nums">
          {t("developerIntro", {
            open: all.filter((r) => r.status !== "FIXED").length,
            total: all.length,
          })}
        </p>
      )}
      {all.length === 0 ? (
        <p className={`${PANEL} text-muted p-6 text-center`}>{t("allEmpty")}</p>
      ) : (
        <ul className="space-y-4">
          {all.map((r) => (
            <li
              key={r.id}
              className={`${PANEL} space-y-3 p-4 sm:p-5 ${r.status === "NEW" ? "border-l-danger border-l-4" : ""}`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASS[r.status]}`}
                >
                  {t(`status.${r.status}`)}
                </span>
                <h2 className={SUBSECTION_TITLE}>{r.reporterName}</h2>
              </div>
              <InfoList
                rows={[
                  [t("reportedOn"), when(r.createdAt)],
                  [
                    t("page"),
                    <span key="page" className="font-mono text-sm">
                      {r.page}
                    </span>,
                  ],
                  [t("context"), r.context ?? "—"],
                  ...(r.resolvedAt
                    ? ([[t("fixedOn"), when(r.resolvedAt)]] as [string, string][])
                    : []),
                ]}
              />
              <p className="whitespace-pre-line">{r.description}</p>
              <form
                // New key once saved: the fields show the saved status, not the previous one.
                key={`${r.status}-${r.devNote ?? ""}`}
                action={setProblemStatusAction.bind(null, r.id)}
                className="grid gap-3 border-t pt-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-end"
              >
                <Field label={t("statusLabel")}>
                  <select name="status" defaultValue={r.status} className={FIELD_CONTROL}>
                    {PROBLEM_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t(`status.${s}`)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("answerLabel")}>
                  <input
                    name="devNote"
                    defaultValue={r.devNote ?? ""}
                    maxLength={1000}
                    className={FIELD_CONTROL}
                  />
                </Field>
                <button type="submit" className={BUTTON_SECONDARY}>
                  {t("save")}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
