import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { pickTab, TabLinks } from "@/components/tab-links";
import { ACTION_LINK, BUTTON_PRIMARY, FIELD_CONTROL, SECTION_TITLE } from "@/components/ui";
import { ConsolePageHead, PANEL, PANEL_BODY } from "@/components/admin/console-panel";
import { AddressField } from "@/components/address-field";
import { Field } from "@/components/field";
import { PHONE_PATTERN } from "@/lib/driver-form";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { LEGAL_FIELDS } from "@/lib/legal-info";
import { AgencySignatureForm } from "@/components/admin/agency-signature-form";
import { SignatureImage } from "@/components/signature-image";
import { hasAllRights } from "@/server/roles";
import { getAgencySignature } from "@/server/site-settings";
import { requireAdmin } from "@/server/auth";
import { getCurrentTerms, getLegalInfo, listTermsVersions } from "@/server/legal-documents";
import { saveAgencySignatureAction, saveLegalInfoAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("LegalAdmin");
  return { title: t("title") };
}

// Legal documents of the site (LEGAL right): publisher details and rental terms. Documents
// already issued (contracts, invoices) keep the text in force when they were issued.
export default async function AdminLegalPage({ searchParams }: PageProps<"/[locale]/admin/legal">) {
  const t = await getTranslations("LegalAdmin");
  return (
    <section className="max-w-3xl space-y-5">
      <ConsolePageHead title={t("title")} description={t("intro")} />
      <Suspense fallback={<Loading />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

// Three tabs, one part each, the selector docked at the bottom on phones (like the other pages).
// After a save the action lands on ?saved=<part>, which opens that part's tab.
const TABS = ["terms", "signature", "legal"] as const;

async function Content({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/legal">["searchParams"];
}) {
  await requireAdmin("LEGAL");
  const [{ tab: asked, saved }, t] = await Promise.all([
    searchParams,
    getTranslations("LegalAdmin"),
  ]);
  const tab = pickTab(asked ?? saved, TABS);
  return (
    <div className="space-y-5">
      <TabLinks
        look="pills"
        label={t("title")}
        current={tab}
        tabs={TABS.map((k) => ({
          key: k,
          label: t(`tabs.${k}`),
          href: k === "terms" ? "/admin/legal" : `/admin/legal?tab=${k}`,
        }))}
      />
      <Suspense>
        <MediatorWarning />
      </Suspense>
      {saved === tab && (
        <p role="status" className={`${PANEL} border-l-success border-l-4 px-4 py-3 font-medium`}>
          {t(`saved.${tab}`)}
        </p>
      )}
      {tab === "terms" ? (
        <Terms />
      ) : tab === "signature" ? (
        <AgencySignatureSection />
      ) : (
        <LegalInfoForm />
      )}
    </div>
  );
}

/** The consumer mediator is a legal must (L612-1): said on every tab until it is entered. */
async function MediatorWarning() {
  await requireAdmin("LEGAL");
  const [t, info] = await Promise.all([getTranslations("LegalAdmin"), getLegalInfo()]);
  if (info.mediatorName) return null;
  return (
    <p role="note" className={`${PANEL} border-l-warning border-l-4 px-4 py-3`}>
      {t("legal.mediatorMissing")}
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
    <section className={`${PANEL_BODY} space-y-4`}>
      <h2 className={SECTION_TITLE}>{t("terms.title")}</h2>
      <p>
        {t("terms.current", {
          version: current.version,
          date: format.dateTime(new Date(current.date), { dateStyle: "long" }),
        })}{" "}
        {current.draft && (
          <span className="border-warning text-warning bg-warning/10 rounded-full border border-dashed px-2.5 py-0.5 text-xs font-semibold">
            {t("status.draft")}
          </span>
        )}
      </p>
      {versions.length === 0 && <p className="text-muted text-sm">{t("terms.builtIn")}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/admin/legal/terms" className={`${BUTTON_PRIMARY} max-sm:w-full`}>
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
            formatDateTime(format, v.publishedAt),
            v.publishedByName,
            t(v.draft ? "status.draft" : "status.final"),
          ])}
        />
      )}
    </section>
  );
}

/** Locali's signature for the agency: seen by the legal staff, drawn by the owner only. */
async function AgencySignatureSection() {
  const { user } = await requireAdmin("LEGAL");
  const [t, signature, locale, format] = await Promise.all([
    getTranslations("LegalAdmin.agencySignature"),
    getAgencySignature(),
    getLocale(),
    getFormatter(),
  ]);
  const owner = hasAllRights(user);
  return (
    <section id="signature" className={`${PANEL_BODY} space-y-4`}>
      <h2 className={SECTION_TITLE}>{t("title")}</h2>
      <p className="text-muted text-sm">{t("intro")}</p>
      {signature ? (
        <div className="space-y-2">
          <p className="text-sm">
            {t("current", {
              name: signature.byName ?? "",
              date: signature.at ? formatDateTime(format, signature.at) : "",
            })}
          </p>
          <SignatureImage
            drawing={signature.drawing}
            label={t("title")}
            className="bg-background rounded-control block h-24 w-full max-w-60 border"
          />
        </div>
      ) : (
        <p className="text-sm">{t("none")}</p>
      )}
      {owner ? (
        <AgencySignatureForm
          action={saveAgencySignatureAction.bind(null, locale)}
          labels={{
            draw: signature ? t("replace") : t("draw"),
            hint: t("hint"),
            clear: t("clear"),
            required: t("required"),
            save: signature ? t("replace") : t("save"),
          }}
        />
      ) : (
        <p className="text-muted text-sm">{t("ownerOnly")}</p>
      )}
    </section>
  );
}

async function LegalInfoForm() {
  await requireAdmin("LEGAL");
  const [t, info, locale] = await Promise.all([
    getTranslations("LegalAdmin"),
    getLegalInfo(),
    getLocale(),
  ]);
  return (
    <form action={saveLegalInfoAction.bind(null, locale)} className={`${PANEL_BODY} space-y-4`}>
      <h2 className={SECTION_TITLE}>{t("legal.title")}</h2>
      <p className="text-muted text-sm">{t("legal.intro")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {LEGAL_FIELDS.map((field) => (
          <Field key={field} label={t(`fields.${field}`)}>
            {field === "address" ? (
              <AddressField
                name={field}
                required={false}
                fillForm={false}
                maxLength={300}
                defaultValue={info[field] ?? ""}
                className={FIELD_CONTROL}
              />
            ) : (
              <input
                name={field}
                defaultValue={info[field] ?? ""}
                maxLength={300}
                type={
                  field === "email"
                    ? "email"
                    : field === "mediatorWebsite"
                      ? "url"
                      : field === "phone"
                        ? "tel"
                        : "text"
                }
                pattern={field === "phone" ? PHONE_PATTERN : undefined}
                className={FIELD_CONTROL}
              />
            )}
          </Field>
        ))}
      </div>
      <button type="submit" className={`${BUTTON_PRIMARY} max-sm:w-full`}>
        {t("legal.save")}
      </button>
    </form>
  );
}
