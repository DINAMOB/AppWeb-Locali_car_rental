import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { HelpSections, type HelpSection } from "@/components/help-sections";
import { Loading } from "@/components/loading";
import { ACTION_LINK, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/server/auth";

export async function generateMetadata() {
  const t = await getTranslations("Help");
  return { title: t("admin.title") };
}

/** Staff guide: how a rental goes through the back office. */
export default function AdminHelpPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Guide />
    </Suspense>
  );
}

async function Guide() {
  await requireAdmin();
  const t = await getTranslations("Help");
  return (
    <article className="max-w-3xl space-y-8">
      <div className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("admin.title")}</h1>
        <p className="text-muted">{t("admin.intro")}</p>
      </div>
      <HelpSections sections={t.raw("admin.sections") as HelpSection[]} />
      {/* What customers read, to answer them with the same words. */}
      <Link href="/help" className={ACTION_LINK}>
        {t("admin.customerHelp")}
        <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}
