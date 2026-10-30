"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

/**
 * Real links rather than a <select>: they work even when JavaScript fails to load,
 * and switching takes one tap. The current page and its query (search dates) are kept.
 */
export function LocaleSwitcher() {
  const t = useTranslations("Nav");
  const current = useLocale();
  const pathname = usePathname(); // without the locale prefix
  const query = useSearchParams().toString();
  const href = query ? `${pathname}?${query}` : pathname;

  return (
    <div role="group" aria-label={t("language")} className="flex text-xs font-medium">
      {routing.locales.map((locale) => (
        <Link
          key={locale}
          href={href}
          locale={locale}
          hrefLang={locale}
          lang={locale}
          aria-current={locale === current ? "true" : undefined}
          className="aria-[current=true]:bg-surface rounded-control px-2 py-1 tracking-[0.1em] aria-[current=true]:font-semibold"
        >
          {locale.toUpperCase()}
        </Link>
      ))}
    </div>
  );
}
