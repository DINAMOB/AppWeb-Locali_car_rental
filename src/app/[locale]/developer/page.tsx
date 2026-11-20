import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { MaintenanceSwitch } from "@/components/developer/maintenance-switch";
import { InfoList } from "@/components/info-list";
import { Loading } from "@/components/loading";
import {
  BUTTON_SECONDARY,
  DESCRIPTION,
  INFO_TERM,
  PAGE_TITLE,
  SUBSECTION_TITLE,
} from "@/components/ui";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { PROBLEM_STATUSES, type ProblemStatus } from "@/lib/problem-report";
import { requireDeveloper } from "@/server/auth";
import { listAllProblemReports } from "@/server/problem-reports";
import { setProblemStatusAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Support");
  return { title: t("developer"), robots: { index: false } };
}

/** Status colours: new needs a look (danger), in progress the accent, fixed quiet. */
const STATUS_CLASS: Record<ProblemStatus, string> = {
  NEW: "border-danger text-danger",
  IN_PROGRESS: "border-accent",
  FIXED: "border-line text-muted",
};

const INPUT = "border-field bg-field-background rounded-card w-full border px-3 py-2";

// Developer space: the team's problem reports, nothing else. Developer accounts are not staff:
// no back office page, no customer, vehicle or booking data (requireAdmin refuses them).
export default async function DevPage() {
  const t = await getTranslations("Support");
  return (
    // data-console: no public footer or tab bar here (globals.css), this account cannot book.
    <section data-console className="max-w-4xl space-y-8">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("developer")}</h1>
        <p className={DESCRIPTION}>{t("developerScope")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <DeveloperOnly />
      </Suspense>
    </section>
  );
}

async function DeveloperOnly() {
  await requireDeveloper();
  return (
    <>
      <MaintenanceSwitch />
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
  const when = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
  return (
    <div className="space-y-4">
      {all.length > 0 && (
        <p className="font-medium">
          {t("developerIntro", {
            open: all.filter((r) => r.status !== "FIXED").length,
            total: all.length,
          })}
        </p>
      )}
      {all.length === 0 ? (
        <p className={DESCRIPTION}>{t("allEmpty")}</p>
      ) : (
        <ul className="space-y-4">
          {all.map((r) => (
            <li key={r.id} className="rounded-card space-y-3 border p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`rounded-control inline-flex items-center border px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[r.status]}`}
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
                className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-end"
              >
                <label className="block space-y-1">
                  <span className={INFO_TERM}>{t("statusLabel")}</span>
                  <select name="status" defaultValue={r.status} className={INPUT}>
                    {PROBLEM_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t(`status.${s}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className={INFO_TERM}>{t("answerLabel")}</span>
                  <input
                    name="devNote"
                    defaultValue={r.devNote ?? ""}
                    maxLength={1000}
                    className={INPUT}
                  />
                </label>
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
