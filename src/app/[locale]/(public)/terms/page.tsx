import { useFormatter, useTranslations } from "next-intl";
import { PAGE_TITLE } from "@/components/ui";
import { getTranslations } from "next-intl/server";
import { DraftNotice, LegalSection, legalTags } from "@/components/legal-page";
import { TERMS } from "@/lib/terms";

export async function generateMetadata() {
  const t = await getTranslations("Terms");
  return { title: t("title") };
}

// Paragraphs of each section, in messages/<locale>.json under Terms.sections.
const SECTIONS = {
  object: ["p1"],
  booking: ["p1", "p2"],
  price: ["p1", "p2"],
  deposit: ["p1", "p2"],
  driver: ["p1", "p2"],
  insurance: ["p1", "p2"],
  handover: ["p1", "p2"],
  fines: ["p1", "p2"],
  cancellation: ["p1"],
  withdrawal: ["p1"],
  privacy: ["p1"],
  disputes: ["p1", "p2"],
} as const;

// Rental terms (CGL). Accepted before payment; the version is stored on each booking.
export default function TermsPage() {
  const t = useTranslations("Terms");
  const format = useFormatter();
  type Key = Parameters<typeof t.rich>[0];

  return (
    <article className="max-w-prose space-y-8">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted text-sm">
          {t("version", {
            version: TERMS.version,
            date: format.dateTime(new Date(TERMS.date), { dateStyle: "long" }),
          })}
        </p>
      </header>
      {TERMS.draft && <DraftNotice>{t("draft")}</DraftNotice>}

      {Object.entries(SECTIONS).map(([key, paragraphs]) => (
        <LegalSection key={key} title={t(`sections.${key}.title` as Key)}>
          {paragraphs.map((p) => (
            <p key={p}>{t.rich(`sections.${key}.${p}` as Key, legalTags)}</p>
          ))}
        </LegalSection>
      ))}
    </article>
  );
}
