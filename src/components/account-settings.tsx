import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { SECTION_TITLE } from "@/components/ui";
import { AccountPageHead } from "./account-page-head";

// Shared frame of the three "about me" pages (profile, documents, security): the account's head,
// and each topic in its own card with its state said up front.

export type SettingsTab = "profile" | "documents" | "security";

/** The page's head: the account's own (AccountPageHead); the account menu leads between them. */
export async function SettingsHeader({ current }: { current: SettingsTab }) {
  const t = await getTranslations("AccountSettings");
  return <AccountPageHead title={t(current)} />;
}

// State colours of the charter (D42), as on the booking badges: green = done, amber = to do.
type Tone = "good" | "warn" | "neutral";
const TONE: Record<Tone, string> = {
  good: "border-success text-success bg-success/10",
  warn: "border-warning text-warning bg-warning/10",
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
              i.done ? "bg-success text-success-foreground" : "border-warning text-warning border"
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
