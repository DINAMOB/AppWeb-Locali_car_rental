import { Link } from "@/i18n/navigation";

export type TabLink = { key: string; label: string; href: string; count?: number };

/**
 * Tabs of one back office page, as links (`?tab=…`): each tab has its own address, survives a
 * reload and works without JavaScript. The page reads the tab and renders only that part.
 */
export function TabLinks({
  tabs,
  current,
  label,
  tour,
}: {
  tabs: TabLink[];
  current: string;
  label: string;
  /** Anchor of the guided tours (src/lib/admin-tours.ts). */
  tour?: string;
}) {
  return (
    <nav aria-label={label} data-tour={tour} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b">
        {tabs.map((tab) => {
          const active = tab.key === current;
          return (
            <li key={tab.key}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-medium ${
                  active ? "border-accent" : "text-muted hover:text-foreground border-transparent"
                }`}
              >
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span className="bg-surface rounded-control px-1.5 text-xs tabular-nums">
                    {tab.count}
                  </span>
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
