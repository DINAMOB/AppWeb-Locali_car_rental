"use client";

import { useTranslations } from "next-intl";
import { useDeferredValue, useState } from "react";
import { SECTION_TITLE } from "@/components/ui";

export type HelpSection = { title: string; items: { q: string; a: string }[] };

/** Accents and case ignored: "etat" finds "État des lieux". */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * Help pages (customer and staff): a search over questions and answers, the topics as cards
 * (jump links), then each topic in its own panel with its answers folded under the questions
 * (native <details>). While searching, only matching questions stay, already open.
 * Texts come translated from the page (Help.* messages).
 */
export function HelpSections({ sections }: { sections: HelpSection[] }) {
  const t = useTranslations("HelpSearch");
  const [query, setQuery] = useState("");
  const q = fold(useDeferredValue(query).trim());
  const shown = sections
    .map((s, i) => ({
      ...s,
      id: `help-${i}`,
      items: q ? s.items.filter((it) => fold(`${it.q} ${it.a}`).includes(q)) : s.items,
    }))
    .filter((s) => s.items.length > 0);
  const count = shown.reduce((n, s) => n + s.items.length, 0);

  return (
    <div className="space-y-8">
      <div className="max-w-2xl space-y-2">
        <label className="relative block">
          <span className="sr-only">{t("search")}</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="text-muted pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="border-field bg-field-background rounded-card min-h-12 w-full border py-3 pr-4 pl-12 text-base"
          />
        </label>
        {q && (
          <p role="status" className="text-muted text-sm">
            {count > 0 ? t("results", { count }) : t("noResult")}
          </p>
        )}
      </div>

      {/* Large screens: the topics in a column that stays in view, the answers beside it. */}
      <div
        className={q ? "" : "lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start lg:gap-10"}
      >
        {/* Topics as cards, only when not searching: one click to the right panel. */}
        {!q && (
          <nav
            aria-label={t("topics")}
            className="max-lg:mb-8 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
          >
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 lg:gap-2">
              {shown.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="bg-surface rounded-card hover:border-accent flex h-full flex-col justify-between gap-1 border border-transparent p-4 transition-colors lg:px-4 lg:py-3"
                  >
                    <span className="font-semibold">{s.title}</span>
                    <span className="text-muted text-sm">
                      {t("questions", { count: s.items.length })}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div className="min-w-0 space-y-6">
          {shown.map((section) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-title`}
              className="rounded-card scroll-mt-24 space-y-2 border p-4 sm:p-6"
            >
              <h2 id={`${section.id}-title`} className={SECTION_TITLE}>
                {section.title}
              </h2>
              <div className="divide-y">
                {section.items.map((item) => (
                  // A new key while searching: matching answers open, closed again after.
                  <details key={`${item.q}-${q ? "open" : "closed"}`} open={!!q} className="group">
                    <summary className="hover:text-link flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium transition-colors [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <span
                        aria-hidden="true"
                        className="bg-surface inline-flex size-7 shrink-0 items-center justify-center rounded-full text-lg leading-none transition-transform group-open:rotate-45"
                      >
                        +
                      </span>
                    </summary>
                    <p className="border-accent mb-4 max-w-prose border-l-4 pl-4">{item.a}</p>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
