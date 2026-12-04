"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ACTION_LINK, BUTTON_PRIMARY, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";

/** Unexpected failure in a page (database down…): translated, with a way out. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("Errors");
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-8 md:py-16">
      <span aria-hidden="true" className="bg-accent block h-1 w-16" />
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <p className="text-muted max-w-prose text-lg">{t("text")}</p>
      <div className="flex flex-wrap items-center gap-6">
        <button type="button" onClick={() => retry()} className={BUTTON_PRIMARY}>
          {t("retry")}
        </button>
        <Link href="/" className={ACTION_LINK}>
          {t("home")}
        </Link>
      </div>
    </div>
  );
}
