import { notFound } from "next/navigation";
import { connection } from "next/server";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EmailEditor } from "@/components/admin/email-editor";
import { Loading } from "@/components/loading";
import { TabLinks } from "@/components/tab-links";
import { ACTION_LINK, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import {
  COMMON_EMAIL_PAGE,
  EMAIL_GROUPS,
  EMAIL_KINDS,
  isEmailPage,
  type EmailKind,
} from "@/lib/email-texts";
import { requireAdmin } from "@/server/auth";
import { buildEmailPreview } from "@/server/email-previews";
import { emailPageTexts } from "@/server/email-texts";
import { getLegalInfo } from "@/server/legal-documents";
import { saveEmailTextsAction } from "../actions";
import { PANEL } from "@/components/admin/console-panel";

export async function generateMetadata() {
  const t = await getTranslations("AdminEmails");
  return { title: t("title") };
}

/** Languages are named in themselves, like the language switcher. */
const LANGUAGE_NAMES: Record<Locale, string> = { fr: "Français", en: "English" };

// One email (or the shared sentences) in one language: the texts and what the customer sees.
export default function AdminEmailPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/emails/[page]">) {
  return (
    <section className="space-y-5">
      <Suspense fallback={<Loading />}>
        <Editor params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Editor({
  params,
  searchParams,
}: Pick<PageProps<"/[locale]/admin/emails/[page]">, "params" | "searchParams">) {
  await requireAdmin("LEGAL");
  await connection();
  const [{ page }, { lang }] = await Promise.all([params, searchParams]);
  if (!isEmailPage(page)) notFound();
  const locale: Locale = hasLocale(routing.locales, lang) ? lang : routing.defaultLocale;
  const [t, { AdminEmails }, seller] = await Promise.all([
    getTranslations("AdminEmails"),
    getMessages(),
    getLegalInfo(),
  ]);
  const sample: EmailKind = page === COMMON_EMAIL_PAGE ? "extensionRejected" : page;
  const preview = buildEmailPreview(sample, locale, seller, new Date());
  const fields = emailPageTexts(page, locale).map((f) => ({
    ...f,
    label: t(`fields.${f.key.split(".").pop()}` as Parameters<typeof t>[0]),
  }));
  const title = page === COMMON_EMAIL_PAGE ? t("commonPage") : t(`kinds.${page}`);
  // Back to the tab this email is listed in.
  const group =
    Object.entries(EMAIL_GROUPS).find(([, kinds]) =>
      (kinds as readonly string[]).includes(page),
    )?.[0] ?? "common";

  return (
    <>
      <header className="space-y-2">
        <Link href={`/admin/emails?tab=${group}`} className={ACTION_LINK}>
          {t("back")}
        </Link>
        <h1 className={PAGE_TITLE}>{title}</h1>
        <p className="text-muted max-w-prose text-sm">{t("sampleNote")}</p>
        {page === "bookingReceived" && (
          <p
            role="note"
            className={`${PANEL} border-l-warning max-w-prose border-l-4 px-4 py-3 text-sm`}
          >
            {t("legalWarning")}
          </p>
        )}
      </header>
      <TabLinks
        look="pills"
        label={t("language")}
        current={locale}
        tabs={routing.locales.map((l) => ({
          key: l,
          label: LANGUAGE_NAMES[l],
          href: `/admin/emails/${page}?lang=${l}`,
        }))}
      />
      <NextIntlClientProvider messages={{ AdminEmails }}>
        <EmailEditor
          // A new language starts from its own texts.
          key={locale}
          page={page}
          locale={locale}
          fields={fields}
          initialPreview={{ subject: preview.subject, html: preview.html, text: preview.text }}
          samples={
            page === COMMON_EMAIL_PAGE
              ? EMAIL_KINDS.map((k) => ({ value: k, label: t(`kinds.${k}`) }))
              : undefined
          }
          action={saveEmailTextsAction.bind(null, page, locale)}
        />
      </NextIntlClientProvider>
    </>
  );
}
