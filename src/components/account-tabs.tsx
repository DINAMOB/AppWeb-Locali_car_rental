"use client";

import { Link, usePathname } from "@/i18n/navigation";
import { ACCOUNT_TAB } from "./ui";

export type AccountTab = { href: string; label: string };

/** Which tab a page belongs to: the bookings open from the first one. */
const isCurrent = (href: string, pathname: string) =>
  href === "/account"
    ? pathname === href || /^\/account\/(bookings|invoices)/.test(pathname)
    : pathname.startsWith(href);

/** The account's pages, on one row. Reads the path: wrap it in <Suspense>. */
export function AccountTabs({ items }: { items: AccountTab[] }) {
  const pathname = usePathname(); // without the locale prefix
  return <AccountTabLinks items={items} current={(href) => isCurrent(href, pathname)} />;
}

export function AccountTabLinks({
  items,
  current,
}: {
  items: AccountTab[];
  current?: (href: string) => boolean;
}) {
  return items.map((item) => (
    <li key={item.href}>
      <Link
        href={item.href}
        aria-current={current?.(item.href) ? "page" : undefined}
        className={ACCOUNT_TAB}
      >
        {item.label}
      </Link>
    </li>
  ));
}
