import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { COMMON_EMAIL_PAGE, EMAIL_GROUPS, type EmailGroup } from "@/lib/email-texts";
import { requireAdmin } from "@/server/auth";
import { listChangedEmailPages } from "@/server/email-texts";

export async function generateMetadata() {
  const t = await getTranslations("AdminEmails");
  return { title: t("title") };
}

// Wording of the automatic emails (LEGAL right): one page per email, plus the shared sentences.
export default async function AdminEmailsPage() {
  const t = await getTranslations("AdminEmails");
  return (
    <section className="max-w-3xl space-y-8">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <EmailList />
      </Suspense>
    </section>
  );
}

async function EmailList() {
  await requireAdmin("LEGAL");
  await connection();
  const [t, changed] = await Promise.all([getTranslations("AdminEmails"), listChangedEmailPages()]);
  // A page counts as changed when one of its texts is, in any language.
  const isChanged = (page: string) => routing.locales.some((l) => changed[l].has(page));
  const entry = (page: string, label: string) => (
    <li key={page}>
      <Link
        href={`/admin/emails/${page}`}
        className="hover:bg-surface flex min-h-12 items-center justify-between gap-3 px-4 py-2"
      >
        <span className="text-link font-medium underline-offset-2 hover:underline">{label}</span>
        {isChanged(page) && (
          <span className="border-accent rounded-control border px-2 text-xs font-medium">
            {t("changed")}
          </span>
        )}
      </Link>
    </li>
  );

  return (
    <div className="space-y-8">
      {(Object.keys(EMAIL_GROUPS) as EmailGroup[]).map((group) => (
        <section key={group} aria-labelledby={`emails-${group}`} className="space-y-2">
          <h2 id={`emails-${group}`} className={SECTION_TITLE}>
            {t(`groups.${group}`)}
          </h2>
          <ul className="rounded-card divide-y border">
            {EMAIL_GROUPS[group].map((kind) => entry(kind, t(`kinds.${kind}`)))}
          </ul>
        </section>
      ))}
      <section aria-labelledby="emails-common" className="space-y-2">
        <h2 id="emails-common" className={SECTION_TITLE}>
          {t("groups.common")}
        </h2>
        <ul className="rounded-card divide-y border">
          {entry(COMMON_EMAIL_PAGE, t("commonPage"))}
        </ul>
      </section>
    </div>
  );
}
