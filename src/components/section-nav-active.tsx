"use client";

import { usePathname } from "@/i18n/navigation";
import { SectionNavList, type SectionNavItem } from "./section-nav-list";

/** Marks the current page. The first item is the section home: exact match only. */
export function ActiveSectionNav({ title, items }: { title: string; items: SectionNavItem[] }) {
  const pathname = usePathname(); // without the locale prefix
  const current =
    items.find((item, i) =>
      i === 0
        ? pathname === item.href
        : pathname === item.href || pathname.startsWith(`${item.href}/`),
    )?.href ?? null;
  return <SectionNavList title={title} items={items} current={current} />;
}
