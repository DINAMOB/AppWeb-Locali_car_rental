import { Link } from "@/i18n/navigation";

export type TabLink = { key: string; label: string; href: string; count?: number };

const LINE = {
  list: "flex min-w-max gap-1 border-b",
  item: "-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-medium",
  active: "border-accent",
  idle: "text-muted hover:text-foreground border-transparent",
  count: "bg-surface rounded-control px-1.5 text-xs tabular-nums",
  activeCount: "bg-surface rounded-control px-1.5 text-xs tabular-nums",
};

/* Back office: a segmented control on a white strip, the current tab a filled ink pill. */
const PILLS = {
  list: "bg-background shadow-card rounded-card inline-flex min-w-max gap-1 border p-1",
  item: "rounded-control inline-flex min-h-10 items-center gap-2 px-4 text-sm font-medium transition-colors",
  active: "bg-selected text-selected-foreground font-semibold",
  idle: "text-muted hover:bg-surface hover:text-foreground",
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
    <nav aria-label={label} data-tour={tour} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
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
