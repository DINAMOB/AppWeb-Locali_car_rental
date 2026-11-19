import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { ACTION_LINK, BUTTON_PRIMARY, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { LEGAL_FIELDS } from "@/lib/legal-info";
import { requireAdmin } from "@/server/auth";
import { getCurrentTerms, getLegalInfo, listTermsVersions } from "@/server/legal-documents";
import { saveLegalInfoAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("LegalAdmin");
  return { title: t("title") };
}

// Legal documents of the site (LEGAL right): publisher details and rental terms. Documents
// already issued (contracts, invoices) keep the text in force when they were issued.
export default async function AdminLegalPage({ searchParams }: PageProps<"/[locale]/admin/legal">) {
  const t = await getTranslations("LegalAdmin");
  return (
    <section className="max-w-3xl space-y-10">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <Saved searchParams={searchParams} />
        <Terms />
        <LegalInfoForm />
      </Suspense>
    </section>
  );
}

async function Saved({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/legal">["searchParams"];
}) {
  await requireAdmin("LEGAL");
  const [{ saved }, t] = await Promise.all([searchParams, getTranslations("LegalAdmin")]);
  if (saved !== "legal" && saved !== "terms") return null;
  return (
    <p role="status" className="bg-surface rounded-card p-3 font-medium">
      {t(`saved.${saved}`)}
    </p>
  );
}

async function Terms() {
  await requireAdmin("LEGAL");
  const [t, format, current, versions] = await Promise.all([
    getTranslations("LegalAdmin"),
    getFormatter(),
    getCurrentTerms(),
    listTermsVersions(),
  ]);
  return (
    <div className="space-y-4">
      <h2 className={SECTION_TITLE}>{t("terms.title")}</h2>
      <p>
        {t("terms.current", {
          version: current.version,
          date: format.dateTime(new Date(current.date), { dateStyle: "long" }),
        })}{" "}
        {current.draft && <span className="text-danger font-semibold">({t("status.draft")})</span>}
      </p>
      {versions.length === 0 && <p className="text-muted text-sm">{t("terms.builtIn")}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/admin/legal/terms" className={BUTTON_PRIMARY}>
          {t("terms.new")}
        </Link>
        <Link href="/terms" className={ACTION_LINK}>
          {t("terms.view")}
        </Link>
      </div>
      {versions.length > 0 && (
        <DataTable
          headers={[
            t("columns.version"),
            t("columns.publishedAt"),
            { label: t("columns.publishedBy"), hideBelow: "sm" },
            t("columns.status"),
          ]}
          rows={versions.map((v) => [
            v.version,
            format.dateTime(v.publishedAt, DATE_TIME_FORMAT),
            v.publishedByName,
            t(v.draft ? "status.draft" : "status.final"),
          ])}
        />
      )}
    </div>
  );
}

const INPUT = "border-field bg-field-background rounded-card w-full border px-3 py-2";

async function LegalInfoForm() {
  await requireAdmin("LEGAL");
  const [t, info, locale] = await Promise.all([
    getTranslations("LegalAdmin"),
    getLegalInfo(),
    getLocale(),
  ]);
  return (
    <form action={saveLegalInfoAction.bind(null, locale)} className="space-y-4">
      <h2 className={SECTION_TITLE}>{t("legal.title")}</h2>
      <p className="text-muted text-sm">{t("legal.intro")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {LEGAL_FIELDS.map((field) => (
          <label key={field} className="block space-y-1">
            <span>{t(`fields.${field}`)}</span>
            <input
              name={field}
              defaultValue={info[field] ?? ""}
              maxLength={300}
              type={field === "email" ? "email" : field === "mediatorWebsite" ? "url" : "text"}
              className={INPUT}
            />
          </label>
        ))}
      </div>
      <button type="submit" className={BUTTON_PRIMARY}>
        {t("legal.save")}
      </button>
    </form>
  );
}
