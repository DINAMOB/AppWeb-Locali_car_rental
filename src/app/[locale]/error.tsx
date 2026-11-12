"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";

/** Unexpected failure in a page (database down…): translated, with a way out. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("Errors");
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="max-w-prose space-y-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p>{t("text")}</p>
      <div className="flex flex-wrap items-center gap-6">
        <button type="button" onClick={() => retry()} className={BUTTON_PRIMARY}>
          {t("retry")}
        </button>
        <Link href="/" className="text-link underline">
          {t("home")}
        </Link>
      </div>
    </div>
  );
}
