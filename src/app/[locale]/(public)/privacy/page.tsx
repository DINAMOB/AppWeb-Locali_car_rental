import { useFormatter, useTranslations } from "next-intl";
import { PAGE_TITLE } from "@/components/ui";
import { ScrollX } from "@/components/scroll-x";
import { getTranslations } from "next-intl/server";
import { DraftNotice, LegalSection, legalTags } from "@/components/legal-page";

export async function generateMetadata() {
  const t = await getTranslations("Privacy");
  return { title: t("title") };
}

/** Date of this text; change it with the text. */
const PRIVACY_DATE = "2026-11-20";
/** Provisional until validated by a lawyer (docs/legal.md, section 3). */
const PRIVACY_DRAFT = true;

// What the database stores today (prisma/schema.prisma). Add a row with every new kind of data.
// Durations must match what the purge does (src/lib/retention.ts, src/server/retention.ts).
const ROWS = [
  "identity",
  "guestBooking",
  "password",
  "google",
  "passkeys",
  "twoFactor",
  "sessions",
  "attempts",
  "license",
  "idDocument",
  "bookings",
  "contract",
  "additionalDrivers",
  "invoices",
  "inspections",
  "requests",
  "payment",
  "ratings",
  "discounts",
  "newsletter",
  "signatures",
  "staffLog",
] as const;
const COLUMNS = ["data", "purpose", "basis", "duration"] as const;

export default function PrivacyPage() {
  const t = useTranslations("Privacy");
  const format = useFormatter();
  type Key = Parameters<typeof t.rich>[0];
  const p = (key: string) => <p>{t.rich(`sections.${key}` as Key, legalTags)}</p>;

  return (
    <article className="max-w-prose space-y-8">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted text-sm">
          {t("updated", { date: format.dateTime(new Date(PRIVACY_DATE), { dateStyle: "long" }) })}
        </p>
      </header>
      {PRIVACY_DRAFT && <DraftNotice>{t("draft")}</DraftNotice>}

      <LegalSection title={t("sections.controller.title")}>{p("controller.p1")}</LegalSection>

      <LegalSection title={t("sections.data.title")}>
        {p("data.p1")}
        {p("data.p2")}
        {/* Phones: one card per kind of data; the long sentences do not fit narrow columns. */}
        <ul className="rounded-card divide-y border sm:hidden">
          {ROWS.map((r) => (
            <li key={r} className="p-3">
              <dl className="space-y-2 text-sm">
                {COLUMNS.map((c) => (
                  <div key={c}>
                    <dt className="text-muted text-xs font-semibold">{t(`columns.${c}`)}</dt>
                    <dd>{t(`rows.${r}.${c}`)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <ScrollX className="rounded-card border max-sm:hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c} scope="col" className="border-b px-3 py-2 font-semibold">
                    {t(`columns.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r} className="border-b last:border-b-0">
                  {COLUMNS.map((c) => (
                    <td key={c} className="px-3 py-2 align-top">
                      {t(`rows.${r}.${c}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollX>
      </LegalSection>

      <LegalSection title={t("sections.card.title")}>{p("card.p1")}</LegalSection>
      <LegalSection title={t("sections.license.title")}>
        {p("license.p1")}
        {p("license.p2")}
        {p("license.p3")}
        {p("license.p4")}
      </LegalSection>
      <LegalSection title={t("sections.photos.title")}>
        {p("photos.p1")}
        {p("photos.p2")}
      </LegalSection>
      <LegalSection title={t("sections.thirdParties.title")}>{p("thirdParties.p1")}</LegalSection>
      <LegalSection title={t("sections.recipients.title")}>
        {p("recipients.p1")}
        {p("recipients.p2")}
        {p("recipients.p3")}
      </LegalSection>
      <LegalSection title={t("sections.staff.title")}>
        {p("staff.p1")}
        {p("staff.p2")}
        {p("staff.p3")}
      </LegalSection>
      <LegalSection title={t("sections.backups.title")}>{p("backups.p1")}</LegalSection>
      <LegalSection title={t("sections.cookies.title")}>
        {p("cookies.p1")}
        {p("cookies.p2")}
      </LegalSection>
      <LegalSection title={t("sections.rights.title")}>
        {p("rights.p1")}
        {p("rights.p2")}
        {p("rights.p3")}
      </LegalSection>
      <LegalSection title={t("sections.deletion.title")}>
        {p("deletion.p1")}
        {p("deletion.p2")}
        {p("deletion.p3")}
      </LegalSection>
    </article>
  );
}
