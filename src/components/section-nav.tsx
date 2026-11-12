import { Suspense } from "react";
import { ActiveSectionNav } from "./section-nav-active";
import { SectionNavList, type SectionNavItem } from "./section-nav-list";

/**
 * Sidebar for the account and admin areas. Navigation only: access is checked by each page.
 * The current path is request data: the list renders at once, the current page is marked when
 * the path is known.
 */
export function SectionNav({ title, items }: { title: string; items: SectionNavItem[] }) {
  return (
    <Suspense fallback={<SectionNavList title={title} items={items} current={null} />}>
      <ActiveSectionNav title={title} items={items} />
    </Suspense>
  );
}
