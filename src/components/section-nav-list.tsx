import { Link } from "@/i18n/navigation";

export type SectionNavItem = { href: string; label: string };

/**
 * List of the account or admin sidebar. `current` is the active href (null while the path is
 * not known yet). Phones: one scrollable row, so ten admin entries do not push the page down.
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
    <nav aria-label={title} className="w-full min-w-0 shrink-0 md:w-52 print:hidden">
      <p className="mb-2 font-semibold">{title}</p>
      {/* Phones: the current entry comes first, and the right edge fades to show the row scrolls. */}
      <ul
        className={`-mx-1 flex gap-1 px-1 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0 ${
          items.length <= 3 ? "flex-wrap" : "overflow-x-auto max-md:mask-r-from-85%"
        }`}
      >
        {items.map((item) => (
          <li key={item.href} className="shrink-0 max-md:has-[[aria-current=page]]:order-first">
            <Link
              href={item.href}
              aria-current={item.href === current ? "page" : undefined}
              className="rounded-control hover:bg-surface aria-[current=page]:bg-surface aria-[current=page]:border-accent inline-flex min-h-11 w-full items-center border-l-2 border-transparent px-3 whitespace-nowrap transition-colors aria-[current=page]:font-semibold"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
