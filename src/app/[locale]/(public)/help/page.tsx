import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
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
  const [t, { HelpSearch }] = await Promise.all([getTranslations("Help"), getMessages()]);
  return (
    <article className="max-w-6xl space-y-10">
      <SectionHead as="h1" compact label={t("navLabel")} title={t("title")} intro={t("intro")} />
      {/* The search runs in the browser: it needs only its few texts. */}
      <NextIntlClientProvider messages={{ HelpSearch }}>
        <HelpSections sections={t.raw("public") as HelpSection[]} />
      </NextIntlClientProvider>
      <p className="bg-surface rounded-card max-w-2xl px-5 py-4 text-sm">
        {t("contact")}{" "}
        <Link href="/legal" className={ACTION_LINK}>
          {t("contactLink")}
        </Link>
      </p>
    </article>
  );
}
