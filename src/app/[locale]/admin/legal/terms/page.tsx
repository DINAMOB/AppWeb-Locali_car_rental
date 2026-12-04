import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { TermsEditor } from "@/components/admin/terms-editor";
import { Loading } from "@/components/loading";
import { ACTION_LINK, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { nextTermsVersion, toTermsMarkup } from "@/lib/terms";
import { requireAdmin } from "@/server/auth";
import { getCurrentTerms } from "@/server/legal-documents";
import { publishTermsAction } from "../actions";

export async function generateMetadata() {
  const t = await getTranslations("LegalAdmin.editor");
  return { title: t("title") };
}

// Writing a new version of the rental terms, starting from the one in force (LEGAL right).
export default async function NewTermsPage() {
  const t = await getTranslations("LegalAdmin");
  return (
    <section className="space-y-5">
      <header className="space-y-3">
        <Link href="/admin/legal" className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {t("title")}
        </Link>
        <h1 className={PAGE_TITLE}>{t("editor.title")}</h1>
        <p className="text-muted max-w-prose text-sm">{t("editor.intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <Editor />
      </Suspense>
    </section>
  );
}

async function Editor() {
  await requireAdmin("LEGAL");
  const [current, locale] = await Promise.all([getCurrentTerms(), getLocale()]);
  return (
    <TermsEditor
      action={publishTermsAction.bind(null, locale)}
      current={current.version}
      initial={{
        version: nextTermsVersion(current.version),
        draft: current.draft,
        fr: toTermsMarkup(current.sections.fr),
        en: toTermsMarkup(current.sections.en),
      }}
    />
  );
}
