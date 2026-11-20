import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ProblemReportForm } from "@/components/admin/problem-report-form";
import { Loading } from "@/components/loading";
import { DESCRIPTION, INFO_TERM, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import type { ProblemStatus } from "@/lib/problem-report";
import { requireAdmin } from "@/server/auth";
import { listAdminSections } from "@/server/admin-nav";
import { listOwnProblemReports } from "@/server/problem-reports";

export async function generateMetadata() {
  const t = await getTranslations("Support");
  return { title: t("title") };
}

/** Status colours: new needs a look (danger), in progress the accent, fixed quiet. */
const STATUS_CLASS: Record<ProblemStatus, string> = {
  NEW: "border-danger text-danger",
  IN_PROGRESS: "border-accent",
  FIXED: "border-line text-muted",
};

// Every staff member reports problems here and follows their own. The developer, a separate
// account without back office access, answers them in /developer.
export default async function SupportPage() {
  const t = await getTranslations("Support");
  return (
    <section className="max-w-4xl space-y-10">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className={DESCRIPTION}>{t("intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <Form />
        <Reports />
      </Suspense>
    </section>
  );
}

async function Form() {
  await requireAdmin();
  return <ProblemReportForm sections={await listAdminSections()} />;
}

async function Reports() {
  const { user } = await requireAdmin();
  const [t, format, own] = await Promise.all([
    getTranslations("Support"),
    getFormatter(),
    listOwnProblemReports(user.id),
  ]);
  const when = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
  const badge = (status: ProblemStatus) => (
    <span
      className={`rounded-control inline-flex items-center border px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[status]}`}
    >
      {t(`status.${status}`)}
    </span>
  );

  return (
    <>
      <section aria-labelledby="mine" className="space-y-4">
        <h2 id="mine" className={SECTION_TITLE}>
          {t("mine")}
        </h2>
        {own.length === 0 ? (
          <p className={DESCRIPTION}>{t("mineEmpty")}</p>
        ) : (
          <ul className="divide-y border-y">
            {own.map((r) => (
              <li key={r.id} className="space-y-1 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  {badge(r.status)}
                  <span className="text-muted text-sm">{when(r.createdAt)}</span>
                  <span className="text-muted font-mono text-xs">{r.page}</span>
                </div>
                <p className="whitespace-pre-line">{r.description}</p>
                {r.devNote && (
                  <p className="border-accent border-l-4 pl-3 text-sm">
                    <span className={INFO_TERM}>{t("answer")} </span>
                    {r.devNote}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
