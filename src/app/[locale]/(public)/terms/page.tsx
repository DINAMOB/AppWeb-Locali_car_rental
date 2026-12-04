import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  DraftNotice,
  LegalColumns,
  LegalHeader,
  LegalSection,
  LegalText,
} from "@/components/legal-page";
import { Loading } from "@/components/loading";
import { toLocale } from "@/i18n/routing";
import { getCurrentTerms } from "@/server/legal-documents";

export async function generateMetadata() {
  const t = await getTranslations("Terms");
  return { title: t("title") };
}

// Rental terms (CGL). Accepted before booking; the version is stored on each booking.
// The text in force is the newest version published from /admin/legal (or the built-in one).
export default async function TermsPage() {
  const t = await getTranslations("Terms");
  return (
    <article className="space-y-8">
      <LegalHeader title={t("title")} />
      <Suspense fallback={<Loading />}>
        <TermsBody />
      </Suspense>
    </article>
  );
}

async function TermsBody() {
  await connection(); // read at request time: a publication shows at once
  const [t, format, locale, terms] = await Promise.all([
    getTranslations("Terms"),
    getFormatter(),
    getLocale(),
    getCurrentTerms(),
  ]);
  const sections = terms.sections[toLocale(locale)];
  return (
    <LegalColumns toc={sections.map((s, i) => ({ id: `terms-${i + 1}`, title: s.title }))}>
      <p className="text-muted text-sm">
        {t("version", {
          version: terms.version,
          date: format.dateTime(new Date(terms.date), { dateStyle: "long" }),
        })}
      </p>
      {terms.draft && <DraftNotice>{t("draft")}</DraftNotice>}
      {sections.map((section, i) => (
        <LegalSection key={section.key} id={`terms-${i + 1}`} title={section.title} foldable>
          {section.paragraphs.map((p, i) => (
            <p key={i}>
              <LegalText text={p} />
            </p>
          ))}
        </LegalSection>
      ))}
    </LegalColumns>
  );
}
