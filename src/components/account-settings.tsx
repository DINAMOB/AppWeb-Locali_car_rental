import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { TabLinks } from "@/components/tab-links";
import { ACTION_LINK, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { LeftBehindFlag } from "./left-behind-flag";

// Shared frame of the three "about me" pages (profile, documents, security): one title, tabs
// between them, and each topic in its own card with its state said up front.

export type SettingsTab = "profile" | "documents" | "security";

export async function SettingsHeader({ current }: { current: SettingsTab }) {
  const [t, ta] = await Promise.all([
    getTranslations("AccountSettings"),
    getTranslations("Account"),
  ]);
  return (
    // data-settings: globals.css hides the account sidebar here; tabs and this link replace it.
    <header data-settings className="space-y-5">
      <LeftBehindFlag name="settings" />
      <Link href="/account" className={ACTION_LINK}>
        <span aria-hidden="true">←</span>
        {ta("title")}
      </Link>
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <TabLinks
        label={t("title")}
        current={current}
        tabs={[
          { key: "profile", label: t("profile"), href: "/account/profile" },
          { key: "documents", label: t("documents"), href: "/account/documents" },
          { key: "security", label: t("security"), href: "/account/security" },
        ]}
      />
    </header>
  );
}

type Tone = "good" | "warn" | "neutral";
const TONE: Record<Tone, string> = {
  good: "bg-selected text-selected-foreground border-transparent",
  warn: "border-danger text-danger",
  neutral: "border-line text-muted",
};

/** State of a topic in a few words: "Verified", "Off", "2 keys". Text always says it. */
export function StatePill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE[tone]}`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

/** One topic: title and state on one line, a short explanation, then its content. */
export function SettingsCard({
  id,
  title,
  state,
  description,
  danger = false,
  children,
}: {
  id: string;
  title: string;
  state?: ReactNode;
  description?: ReactNode;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={`rounded-card bg-surface space-y-4 p-5 sm:p-6 ${danger ? "border-danger border" : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id={id} className={`${SECTION_TITLE} ${danger ? "text-danger" : ""}`}>
          {title}
        </h2>
        {state}
      </div>
      {description && <div className="text-muted max-w-prose text-sm">{description}</div>}
      {children}
    </section>
  );
}

/** "What is ready, what is missing" list at the top of a page. */
export function Checklist({ items }: { items: { label: string; done: boolean; note?: string }[] }) {
  return (
    <ul className="bg-background rounded-control grid gap-x-6 gap-y-3 p-4 sm:grid-cols-2 sm:p-5">
      {items.map((i) => (
        <li key={i.label} className="flex items-start gap-2 text-sm">
          <span
            aria-hidden="true"
            className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
              i.done ? "bg-selected text-selected-foreground" : "border-danger text-danger border"
            }`}
          >
            {i.done ? "✓" : "!"}
          </span>
          <span>
            <span className={`block first-letter:uppercase ${i.done ? "" : "font-medium"}`}>
              {i.label}
            </span>
            {i.note && <span className="text-muted block text-sm">{i.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
