import { useFormatter, useTranslations } from "next-intl";
import { ScrollX } from "@/components/scroll-x";
import { getTranslations } from "next-intl/server";
import {
  DraftNotice,
  LegalColumns,
  LegalHeader,
  LegalSection,
  legalTags,
} from "@/components/legal-page";
import { env } from "@/lib/env";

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
  "emailLog",
] as const;
const COLUMNS = ["data", "purpose", "basis", "duration"] as const;
/** The sections below, in order: their titles make the table of contents. */
const SECTIONS = [
  "controller",
  "data",
  "card",
  "license",
  "photos",
  "thirdParties",
  "recipients",
  "staff",
  "backups",
  "cookies",
  "rights",
  "deletion",
] as const;

export default function PrivacyPage() {
  const t = useTranslations("Privacy");
  const format = useFormatter();
  type Key = Parameters<typeof t.rich>[0];
  // Notes still to decide (<todo>) are for the team: shown while developing, never to visitors.
  const tags = env.NODE_ENV === "production" ? { ...legalTags, todo: () => null } : legalTags;
  const p = (key: string) => <p>{t.rich(`sections.${key}` as Key, tags)}</p>;

  const toc = SECTIONS.map((k) => ({ id: `privacy-${k}`, title: t(`sections.${k}.title`) }));

  return (
    <article className="space-y-8">
      <LegalHeader title={t("title")}>
        <p className="text-muted text-sm">
          {t("updated", { date: format.dateTime(new Date(PRIVACY_DATE), { dateStyle: "long" }) })}
        </p>
      </LegalHeader>
      <LegalColumns toc={toc}>
        {PRIVACY_DRAFT && <DraftNotice>{t("draft")}</DraftNotice>}

        <LegalSection id="privacy-controller" title={t("sections.controller.title")}>
          {p("controller.p1")}
        </LegalSection>

        <LegalSection id="privacy-data" title={t("sections.data.title")}>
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

        <LegalSection id="privacy-card" title={t("sections.card.title")}>
          {p("card.p1")}
        </LegalSection>
        <LegalSection id="privacy-license" title={t("sections.license.title")}>
          {p("license.p1")}
          {p("license.p2")}
          {p("license.p3")}
          {p("license.p4")}
        </LegalSection>
        <LegalSection id="privacy-photos" title={t("sections.photos.title")}>
          {p("photos.p1")}
          {p("photos.p2")}
        </LegalSection>
        <LegalSection id="privacy-thirdParties" title={t("sections.thirdParties.title")}>
          {p("thirdParties.p1")}
        </LegalSection>
        <LegalSection id="privacy-recipients" title={t("sections.recipients.title")}>
          {p("recipients.p1")}
          {p("recipients.p2")}
          {p("recipients.p3")}
        </LegalSection>
        <LegalSection id="privacy-staff" title={t("sections.staff.title")}>
          {p("staff.p1")}
          {p("staff.p2")}
          {p("staff.p3")}
        </LegalSection>
        <LegalSection id="privacy-backups" title={t("sections.backups.title")}>
          {p("backups.p1")}
        </LegalSection>
        <LegalSection id="privacy-cookies" title={t("sections.cookies.title")}>
          {p("cookies.p1")}
          {p("cookies.p2")}
        </LegalSection>
        <LegalSection id="privacy-rights" title={t("sections.rights.title")}>
          {p("rights.p1")}
          {p("rights.p2")}
          {p("rights.p3")}
        </LegalSection>
        <LegalSection id="privacy-deletion" title={t("sections.deletion.title")}>
          {p("deletion.p1")}
          {p("deletion.p2")}
          {p("deletion.p3")}
        </LegalSection>
      </LegalColumns>
    </article>
  );
}
