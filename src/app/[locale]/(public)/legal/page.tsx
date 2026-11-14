import { useTranslations } from "next-intl";
import { PAGE_TITLE } from "@/components/ui";
import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { LegalSection, legalTags } from "@/components/legal-page";
import { Loading } from "@/components/loading";
import { env } from "@/lib/env";
import { LEGAL_INFO } from "@/lib/legal-info";

export async function generateMetadata() {
  const t = await getTranslations("Legal");
  return { title: t("title") };
}

// Legal notice required by French law (docs/legal.md, section 1). Linked from the footer.
export default function LegalPage() {
  const t = useTranslations("Legal");
  return (
    <article className="max-w-prose space-y-8">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>

      <LegalSection title={t("publisher.title")}>
        <Fields
          rows={[
            [t("publisher.companyName"), LEGAL_INFO.companyName],
            [t("publisher.legalForm"), LEGAL_INFO.legalForm],
            [t("publisher.address"), LEGAL_INFO.address],
            [t("publisher.registration"), LEGAL_INFO.registration],
            [t("publisher.vatNumber"), LEGAL_INFO.vatNumber],
            [t("publisher.email"), LEGAL_INFO.email],
            [t("publisher.phone"), LEGAL_INFO.phone],
            [t("publisher.director"), LEGAL_INFO.publicationDirector],
          ]}
        />
      </LegalSection>

      <LegalSection title={t("host.title")}>
        {/* The host comes from env, read at request time (not frozen at build). */}
        <Suspense fallback={<Loading />}>
          <HostFields />
        </Suspense>
      </LegalSection>

      <LegalSection title={t("privacy.title")}>
        <p>{t("privacy.controller")}</p>
        <p>{t("privacy.purposes")}</p>
        <p>{t.rich("privacy.rights", legalTags)}</p>
        <p>{t.rich("privacy.complaint", legalTags)}</p>
        <p>{t.rich("privacy.more", legalTags)}</p>
      </LegalSection>

      <LegalSection title={t("cookies.title")}>
        <p>{t("cookies.intro")}</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{t("cookies.session")}</li>
          <li>{t("cookies.locale")}</li>
        </ul>
        <p>{t("cookies.theme")}</p>
        <p>{t("cookies.noConsent")}</p>
      </LegalSection>

      <LegalSection title={t("mediation.title")}>
        <p>{t("mediation.intro")}</p>
        <Fields
          rows={[
            [t("mediation.name"), LEGAL_INFO.mediatorName],
            [t("mediation.website"), LEGAL_INFO.mediatorWebsite],
          ]}
        />
      </LegalSection>
    </article>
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
  return (
    <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="font-semibold">{label}</dt>
          {/* Missing details stay visible so they get filled in before launch. */}
          <dd className={value ? undefined : "text-danger"}>{value ?? t("toComplete")}</dd>
        </div>
      ))}
    </dl>
  );
}
