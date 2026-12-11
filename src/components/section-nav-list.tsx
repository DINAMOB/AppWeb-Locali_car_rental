import { LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";

export type SectionNavItem = { href: string; label: string };

/**
 * List of the account or admin sidebar. `current` is the active href (null while the path is
 * not known yet). Phones: a row of pills docked above the tab bar, the current one filled in ink (one scrollable row when
 * there are many). From md up: a side list, the current entry on mist with an orange rule.
 */
export function SectionNavList({
  title,
  items,
  current,
}: {
  title: string;
  items: SectionNavItem[];
  current: string | null;
}) {
  return (
    // Phones: docked at the bottom of the screen, just above the tab bar, within thumb reach
    // (owner request); the account layout keeps room for it under the content.
    <nav
      aria-label={title}
      className="bg-background w-full min-w-0 shrink-0 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:border-t max-md:px-3 max-md:pt-1.5 max-md:pb-[calc(3.5rem+1px+0.375rem+env(safe-area-inset-bottom))] md:w-56 md:bg-transparent print:hidden"
    >
      <p className={`${LABEL} text-muted mb-3 max-md:sr-only`}>{title}</p>
      {/* Phones: one row in a fixed order (a pill never moves under the thumb), scrolled so the
          current one shows (section-nav-active.tsx); the right edge fades to show it scrolls. */}
      <ul
        data-section-nav
        className={`-mx-1 flex gap-2 px-1 max-md:[scrollbar-width:none] md:mx-0 md:flex-col md:overflow-visible md:px-0 md:pb-1 max-md:[&::-webkit-scrollbar]:hidden ${
          items.length <= 3 ? "flex-wrap" : "overflow-x-auto max-md:mask-r-from-85%"
        }`}
      >
        {items.map((item) => (
          <li key={item.href} className="shrink-0">
            <Link
              href={item.href}
              aria-current={item.href === current ? "page" : undefined}
              className="max-md:hover:border-foreground aria-[current=page]:bg-selected aria-[current=page]:text-selected-foreground md:rounded-control md:hover:bg-surface md:aria-[current=page]:bg-surface md:aria-[current=page]:text-foreground md:aria-[current=page]:border-accent border-field inline-flex min-h-9 w-full items-center rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition-colors aria-[current=page]:border-transparent md:min-h-11 md:border-0 md:border-l-2 md:border-transparent md:px-3 md:text-base md:font-medium md:aria-[current=page]:font-semibold"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
