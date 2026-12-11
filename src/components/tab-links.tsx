import { Link } from "@/i18n/navigation";

export type TabLink = { key: string; label: string; href: string; count?: number };

const LINE = {
  nav: "",
  list: "flex min-w-max gap-1 border-b",
  item: "-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-medium",
  active: "border-accent",
  idle: "text-muted hover:text-foreground border-transparent",
  count: "bg-surface rounded-control px-1.5 text-xs tabular-nums",
  activeCount: "bg-surface rounded-control px-1.5 text-xs tabular-nums",
};

/*
 * Back office: a segmented control on a white strip, the current tab a filled ink pill. Phones:
 * docked at the bottom, running down behind the tab bar (z-50) so no gap shows above it, within thumb reach, like the account menu (owner
 * request 2026-12-11); the admin layout keeps room for it under the content.
 */
/** Phones: a strip docked at the bottom, down behind the tab bar (z-50); other pages reuse it. */
export const BOTTOM_DOCK =
  "max-md:bg-background max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:mx-0 max-md:border-t max-md:px-3 max-md:pt-1.5 max-md:pb-[calc(3.5rem+1px+0.375rem+env(safe-area-inset-bottom))] max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden";

const PILLS = {
  nav: BOTTOM_DOCK,
  list: "bg-background md:shadow-card md:rounded-card flex w-max gap-1.5 md:inline-flex md:gap-1 md:border md:p-1",
  item: "rounded-control inline-flex min-h-9 items-center gap-2 px-4 text-sm font-medium transition-colors md:min-h-10",
  // Phones, docked: every tab outlined so it reads as a button, not as plain text (owner request).
  active:
    "bg-selected text-selected-foreground font-semibold max-md:border max-md:border-transparent",
  idle: "text-muted hover:bg-surface hover:text-foreground max-md:border max-md:border-field max-md:text-foreground",
  count: "bg-surface rounded-full px-2 text-xs tabular-nums",
  activeCount: "bg-primary text-primary-foreground rounded-full px-2 text-xs tabular-nums",
};

/**
 * Tabs of one back office page, as links (`?tab=…`): each tab has its own address, survives a
 * reload and works without JavaScript. The page reads the tab and renders only that part.
 */
export function TabLinks({
  tabs,
  current,
  label,
  tour,
  look = "line",
}: {
  tabs: TabLink[];
  current: string;
  label: string;
  /** Anchor of the guided tours (src/lib/admin-tours.ts). */
  tour?: string;
  /** "line": underlined tabs (account pages); "pills": segmented control (back office). */
  look?: "line" | "pills";
}) {
  const s = look === "pills" ? PILLS : LINE;
  return (
    <nav
      aria-label={label}
      data-tour={tour}
      className={`-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 ${s.nav}`}
    >
      <ul className={s.list}>
        {tabs.map((tab) => {
          const active = tab.key === current;
          return (
            <li key={tab.key}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`${s.item} ${active ? s.active : s.idle}`}
              >
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={active ? s.activeCount : s.count}>{tab.count}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The tab asked for in the URL, or the first one when absent or unknown. */
export function pickTab<T extends string>(value: unknown, tabs: readonly T[]): T {
  return tabs.includes(value as T) ? (value as T) : tabs[0];
}
