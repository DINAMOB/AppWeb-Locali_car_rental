"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { queryInLocale } from "@/lib/safe-redirect";

/** Each language named in itself (not translated): it is the one a reader looks for. */
const LANGUAGE_NAMES: Record<string, string> = { fr: "Français", en: "English" };

/**
 * Real links rather than a <select>: they work even when JavaScript fails to load,
 * and switching takes one tap. The current page and its query (search dates) are kept; the page
 * after sign-in (`next`) moves to the language chosen.
 */
export function LocaleSwitcher() {
  const t = useTranslations("Nav");
  const current = useLocale();
  const pathname = usePathname(); // without the locale prefix
  const query = useSearchParams().toString();
  const hrefIn = (locale: string) => {
    const q = queryInLocale(query, locale, routing.locales);
    return q ? `${pathname}?${q}` : pathname;
  };

  return (
    <div role="group" aria-label={t("language")} className="flex text-xs font-medium">
      {routing.locales.map((locale) => (
        <Link
          key={locale}
          href={hrefIn(locale)}
          locale={locale}
          hrefLang={locale}
          lang={locale}
          aria-current={locale === current ? "true" : undefined}
          // Starts with the visible "FR": voice control finds it by what it shows.
          aria-label={`${locale.toUpperCase()} – ${LANGUAGE_NAMES[locale]}`}
          className="aria-[current=true]:bg-surface rounded-control inline-flex min-h-11 min-w-11 items-center justify-center px-2 tracking-[0.1em] aria-[current=true]:font-semibold"
        >
          {locale.toUpperCase()}
        </Link>
      ))}
    </div>
  );
}
