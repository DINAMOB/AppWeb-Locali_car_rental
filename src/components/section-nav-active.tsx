"use client";

import { useEffect } from "react";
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
  // Phones: the pills scroll sideways in a fixed order; bring the current one into the row's
  // view, without moving the page (only the row scrolls, and only when it overflows).
  useEffect(() => {
    const row = document.querySelector<HTMLElement>("[data-section-nav]");
    const pill = row?.querySelector<HTMLElement>("[aria-current=page]");
    if (!row || !pill || row.scrollWidth <= row.clientWidth) return;
    const shift = pill.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollLeft += shift - (row.clientWidth - pill.offsetWidth) / 2;
  }, [current]);
  return <SectionNavList title={title} items={items} current={current} />;
}
