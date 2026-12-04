import { LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";

export type SectionNavItem = { href: string; label: string };

/**
 * List of the account or admin sidebar. `current` is the active href (null while the path is
 * not known yet). Phones: a row of pills, the current one filled in ink (one scrollable row when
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
    <nav aria-label={title} className="w-full min-w-0 shrink-0 md:w-56 print:hidden">
      <p className={`${LABEL} text-muted mb-3 max-md:sr-only`}>{title}</p>
      {/* Phones: the current entry comes first, and the right edge fades to show the row scrolls. */}
      <ul
        className={`-mx-1 flex gap-2 px-1 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0 ${
          items.length <= 3 ? "flex-wrap" : "overflow-x-auto max-md:mask-r-from-85%"
        }`}
      >
        {items.map((item) => (
          <li key={item.href} className="shrink-0 max-md:has-[[aria-current=page]]:order-first">
            <Link
              href={item.href}
              aria-current={item.href === current ? "page" : undefined}
              className="max-md:hover:border-foreground aria-[current=page]:bg-selected aria-[current=page]:text-selected-foreground md:rounded-control md:hover:bg-surface md:aria-[current=page]:bg-surface md:aria-[current=page]:text-foreground md:aria-[current=page]:border-accent border-field inline-flex min-h-11 w-full items-center rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition-colors aria-[current=page]:border-transparent md:border-0 md:border-l-2 md:border-transparent md:px-3 md:text-base md:font-medium md:aria-[current=page]:font-semibold"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
