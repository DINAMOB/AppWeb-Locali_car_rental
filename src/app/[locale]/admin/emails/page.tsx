import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { pickTab, TabLinks } from "@/components/tab-links";
import { PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { COMMON_EMAIL_PAGE, EMAIL_GROUPS, type EmailGroup } from "@/lib/email-texts";
import { requireAdmin } from "@/server/auth";
import { listChangedEmailPages } from "@/server/email-texts";

export async function generateMetadata() {
  const t = await getTranslations("AdminEmails");
  return { title: t("title") };
}

/** One tab per group of emails, plus the shared sentences: a short list on screen at a time. */
const TABS = [...(Object.keys(EMAIL_GROUPS) as EmailGroup[]), "common"] as const;
type Tab = (typeof TABS)[number];

// Wording of the automatic emails (LEGAL right): one page per email, plus the shared sentences.
export default async function AdminEmailsPage({
  searchParams,
}: PageProps<"/[locale]/admin/emails">) {
  const t = await getTranslations("AdminEmails");
  return (
    <section className="max-w-3xl space-y-6">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted text-sm">{t("intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <EmailList searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function EmailList({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/emails">["searchParams"];
}) {
  await requireAdmin("LEGAL");
  await connection();
  const [t, changed, query] = await Promise.all([
    getTranslations("AdminEmails"),
    listChangedEmailPages(),
    searchParams,
  ]);
  const tab: Tab = pickTab(query.tab, TABS);
  // A page counts as changed when one of its texts is, in any language.
  const isChanged = (page: string) => routing.locales.some((l) => changed[l].has(page));
  const pages =
    tab === "common"
      ? [{ page: COMMON_EMAIL_PAGE, label: t("commonPage") }]
      : EMAIL_GROUPS[tab].map((kind) => ({ page: kind, label: t(`kinds.${kind}`) }));
  // How many emails of each tab differ from the original wording.
  const changedIn = (g: Tab) =>
    (g === "common" ? [COMMON_EMAIL_PAGE] : [...EMAIL_GROUPS[g]]).filter(isChanged).length;

  return (
    <div className="space-y-4">
      <TabLinks
        look="pills"
        label={t("title")}
        current={tab}
        tabs={TABS.map((g) => ({
          key: g,
          label: t(`groups.${g}`),
          href: `/admin/emails?tab=${g}`,
          count: changedIn(g),
        }))}
      />
      <ul className="rounded-card divide-y border">
        {pages.map(({ page, label }) => (
          <li key={page}>
            <Link
              href={`/admin/emails/${page}`}
              className="hover:bg-surface flex min-h-11 items-center justify-between gap-3 px-3 py-1.5 text-sm"
            >
              <span className="text-link font-medium underline-offset-2 hover:underline">
                {label}
              </span>
              {isChanged(page) && (
                <span className="border-accent rounded-control shrink-0 border px-2 text-xs font-medium">
                  {t("changed")}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
