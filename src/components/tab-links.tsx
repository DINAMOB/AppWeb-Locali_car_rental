import { Link } from "@/i18n/navigation";
import { PHONE_STRIP } from "./admin/console-panel";

export type TabLink = { key: string; label: string; href: string; count?: number; alert?: boolean };

/**
 * Tabs of one back office page, as links (`?tab=…`): each tab has its own address, survives a
 * reload and works without JavaScript. The page reads the tab and renders only that part.
 * Phones: a strip under the page's title (ConsolePageHead), one row that scrolls sideways.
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
    <nav
      aria-label={label}
      data-tour={tour}
      className={`${PHONE_STRIP} [scrollbar-width:none] overflow-x-auto max-md:!px-2 md:border-b print:hidden`}
    >
      <ul className="flex w-max gap-1">
        {tabs.map((tab) => {
          const active = tab.key === current;
          return (
            <li key={tab.key}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-12 items-center gap-2 border-b-3 px-3 text-[0.9375rem] whitespace-nowrap transition-colors md:px-4 ${
                  active
                    ? "border-accent font-semibold"
                    : "text-muted hover:text-foreground border-transparent font-medium"
                }`}
              >
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span
                    className={`grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-sm font-semibold tabular-nums ${tab.alert ? "bg-danger text-danger-foreground" : "bg-surface text-foreground"}`}
                  >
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
