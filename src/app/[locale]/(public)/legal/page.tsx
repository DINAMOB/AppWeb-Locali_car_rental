import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { LegalColumns, LegalHeader, LegalSection, legalTags } from "@/components/legal-page";
import { InfoList } from "@/components/info-list";
import { Loading } from "@/components/loading";
import { env } from "@/lib/env";
import { getLegalInfo } from "@/server/legal-documents";

export async function generateMetadata() {
  const t = await getTranslations("Legal");
  return { title: t("title") };
}

// Legal notice required by French law (docs/legal.md, section 1). Linked from the footer.
export default function LegalPage() {
  const t = useTranslations("Legal");
  const keys = ["publisher", "host", "privacy", "cookies", "mediation"] as const;
  const toc = keys.map((k) => ({ id: `legal-${k}`, title: t(`${k}.title`) }));
  return (
    <article className="space-y-8">
      <LegalHeader title={t("title")} />
      <LegalColumns toc={toc}>
        <LegalSection id="legal-publisher" title={t("publisher.title")}>
          {/* Edited from /admin/legal, read at request time. */}
          <Suspense fallback={<Loading />}>
            <PublisherFields />
          </Suspense>
        </LegalSection>

        <LegalSection id="legal-host" title={t("host.title")}>
          {/* The host comes from env, read at request time (not frozen at build). */}
          <Suspense fallback={<Loading />}>
            <HostFields />
          </Suspense>
        </LegalSection>

        <LegalSection id="legal-privacy" title={t("privacy.title")}>
          <p>{t("privacy.controller")}</p>
          <p>{t("privacy.purposes")}</p>
          <p>{t.rich("privacy.rights", legalTags)}</p>
          <p>{t.rich("privacy.complaint", legalTags)}</p>
          <p>{t.rich("privacy.more", legalTags)}</p>
        </LegalSection>

        <LegalSection id="legal-cookies" title={t("cookies.title")}>
          <p>{t("cookies.intro")}</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>{t("cookies.session")}</li>
            <li>{t("cookies.locale")}</li>
          </ul>
          <p>{t("cookies.theme")}</p>
          <p>{t("cookies.noConsent")}</p>
        </LegalSection>

        <LegalSection id="legal-mediation" title={t("mediation.title")}>
          <p>{t("mediation.intro")}</p>
          <Suspense fallback={<Loading />}>
            <MediatorFields />
          </Suspense>
        </LegalSection>
      </LegalColumns>
    </article>
  );
}

async function PublisherFields() {
  await connection();
  const [t, info] = await Promise.all([getTranslations("Legal.publisher"), getLegalInfo()]);
  return (
    <Fields
      rows={[
        [t("companyName"), info.companyName],
        [t("legalForm"), info.legalForm],
        [t("address"), info.address],
        [t("registration"), info.registration],
        [t("vatNumber"), info.vatNumber],
        [t("email"), info.email],
        [t("phone"), info.phone],
        [t("director"), info.publicationDirector],
      ]}
    />
  );
}

async function MediatorFields() {
  await connection();
  const [t, info] = await Promise.all([getTranslations("Legal.mediation"), getLegalInfo()]);
  return (
    <Fields
      rows={[
        [t("name"), info.mediatorName],
        [t("website"), info.mediatorWebsite],
      ]}
    />
  );
}

async function HostFields() {
  await connection();
  const t = await getTranslations("Legal.host");
  return (
    <Fields
      rows={[
        [t("name"), env.LEGAL_HOST_NAME ?? null],
        [t("address"), env.LEGAL_HOST_ADDRESS ?? null],
        [t("phone"), env.LEGAL_HOST_PHONE ?? null],
      ]}
    />
  );
}

function Fields({ rows }: { rows: [label: string, value: string | null][] }) {
  const t = useTranslations("Legal");
  // Missing details stay visible so they get filled in before launch.
  return <InfoList rows={rows} missing={t("toComplete")} />;
}
