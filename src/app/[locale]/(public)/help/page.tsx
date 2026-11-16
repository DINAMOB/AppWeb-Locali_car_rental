import { getTranslations } from "next-intl/server";
import { HelpSections, type HelpSection } from "@/components/help-sections";
import { SectionHead } from "@/components/section-head";
import { ACTION_LINK } from "@/components/ui";
import { Link } from "@/i18n/navigation";

export async function generateMetadata() {
  const t = await getTranslations("Help");
  return { title: t("title"), description: t("intro") };
}

/** Help for visitors and customers: booking, account, contract, pick-up and return. */
export default async function HelpPage() {
  const t = await getTranslations("Help");
  return (
    <article className="max-w-3xl space-y-10">
      <SectionHead as="h1" compact label={t("navLabel")} title={t("title")} intro={t("intro")} />
      <HelpSections sections={t.raw("public") as HelpSection[]} />
      <p className="text-sm">
        {t("contact")}{" "}
        <Link href="/legal" className={ACTION_LINK}>
          {t("contactLink")}
        </Link>
      </p>
    </article>
  );
}
